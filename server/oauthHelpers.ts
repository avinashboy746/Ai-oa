import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;

export type OAuthFlowMode = 'popup' | 'redirect';

export interface PendingOAuthState {
  nonceHash: string;
  expiresAt: number;
  linkUid?: string;
  flow?: OAuthFlowMode;
  redirectUri?: string;
}

interface SignedOAuthStatePayload {
  id: string;
  nonceHash: string;
  exp: number;
  linkUid?: string;
  flow?: OAuthFlowMode;
  redirectUri?: string;
}

const globalStore = globalThis as typeof globalThis & {
  __oaOAuthPendingStates?: Map<string, PendingOAuthState>;
  __oaOAuthUsedStates?: Map<string, number>;
};

const pendingStates = (globalStore.__oaOAuthPendingStates ??= new Map());
const usedStates = (globalStore.__oaOAuthUsedStates ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';

function getStateSigningKey(): Buffer {
  const seed = [
    process.env['OA_SESSION_SECRET']?.trim() || '',
    process.env['DISCORD_CLIENT_SECRET']?.trim() || '',
    process.env['GOOGLE_CLIENT_SECRET']?.trim() || '',
    process.env['OA_ENCRYPTION_KEY']?.trim() || '',
    process.env['GEMINI_API_KEY']?.trim() || '',
    process.env['VERCEL_PROJECT_ID']?.trim() || '',
    process.env['VERCEL_PROJECT_PRODUCTION_URL']?.trim() || '',
  ]
    .filter(Boolean)
    .join('|');

  if (seed) {
    return crypto.createHash('sha256').update(`oa-oauth-state-v1:${seed}`).digest();
  }
  const ephemeral = (globalStore as { __oaEphemeralStateKey?: Buffer }).__oaEphemeralStateKey;
  if (ephemeral) return ephemeral;
  const generated = crypto.randomBytes(32);
  (globalStore as { __oaEphemeralStateKey?: Buffer }).__oaEphemeralStateKey = generated;
  return generated;
}

export function getAppUrl(): string {
  const fromEnv = process.env['APP_URL']?.trim();
  if (fromEnv && fromEnv !== 'MY_APP_URL') {
    const cleaned = fromEnv.replace(/\/+$/, '');
    return /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  }
  if (process.env['VERCEL_PROJECT_PRODUCTION_URL']) {
    return `https://${process.env['VERCEL_PROJECT_PRODUCTION_URL'].replace(/\/+$/, '')}`;
  }
  if (process.env['VERCEL_URL']) {
    return `https://${process.env['VERCEL_URL'].replace(/\/+$/, '')}`;
  }
  return 'http://localhost:3000';
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function getRedirectUri(callbackPath = '/auth/callback', requestHost?: string): string {
  const fromEnv = process.env['APP_URL']?.trim();
  if (fromEnv && fromEnv !== 'MY_APP_URL') {
    return `${getAppUrl()}${callbackPath}`;
  }
  // On Vercel when APP_URL is not explicitly pinned, allow matching the active HTTPS host
  // (e.g. production custom domain or preview deployment) so state cookie and callback stay same-origin.
  if (process.env['VERCEL'] && requestHost) {
    const cleanHost = requestHost.split(',')[0].trim().toLowerCase();
    const prodHost = (process.env['VERCEL_PROJECT_PRODUCTION_URL'] || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
    const vercelHost = (process.env['VERCEL_URL'] || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
    if (
      cleanHost &&
      !cleanHost.includes('localhost') &&
      /^[a-z0-9.-]+(:\d+)?$/.test(cleanHost) &&
      (cleanHost === prodHost || cleanHost === vercelHost || cleanHost.endsWith('.vercel.app'))
    ) {
      return `https://${cleanHost}${callbackPath}`;
    }
  }
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function pruneExpired(map: Map<string, { expiresAt: number }>, now: number): void {
  for (const [key, entry] of map.entries()) {
    if (entry.expiresAt <= now) map.delete(key);
  }
  while (map.size >= MAX_PENDING_STATES) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
}

function pruneUsed(now: number): void {
  for (const [key, exp] of usedStates.entries()) {
    if (exp <= now) usedStates.delete(key);
  }
  while (usedStates.size >= MAX_PENDING_STATES) {
    const oldest = usedStates.keys().next().value;
    if (!oldest) break;
    usedStates.delete(oldest);
  }
}

export function createOAuthState(
  options: { linkUid?: string; flow?: OAuthFlowMode; redirectUri?: string } = {},
): { state: string; nonce: string } {
  const { linkUid, flow = 'popup', redirectUri } = options;
  const now = Date.now();
  pruneExpired(pendingStates, now);
  pruneUsed(now);

  const id = crypto.randomBytes(16).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const nonceHash = sha256Hex(nonce);
  const exp = now + STATE_TTL_MS;

  pendingStates.set(id, {
    nonceHash,
    expiresAt: exp,
    flow,
    ...(redirectUri ? { redirectUri } : {}),
    ...(linkUid ? { linkUid } : {}),
  });

  // Also encode an HMAC-signed state token so Vercel serverless cold starts
  // can validate the browser-bound oauth_state_nonce cookie across instances.
  const payload: SignedOAuthStatePayload = {
    id,
    nonceHash,
    exp,
    flow,
    ...(redirectUri ? { redirectUri } : {}),
    ...(linkUid ? { linkUid } : {}),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getStateSigningKey())
    .update(payloadB64)
    .digest('base64url');
  const state = `s1.${payloadB64}.${sig}`;
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { ok: true; linkUid?: string; flow: OAuthFlowMode; redirectUri?: string } | { ok: false } {
  if (!incomingState || !cookieNonce) return { ok: false };
  const now = Date.now();
  pruneUsed(now);

  if (incomingState.startsWith('s1.')) {
    const parts = incomingState.split('.');
    if (parts.length !== 3) return { ok: false };
    const [, payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return { ok: false };
    const expectedSig = crypto
      .createHmac('sha256', getStateSigningKey())
      .update(payloadB64)
      .digest('base64url');
    const sigBufA = Buffer.from(sigB64);
    const sigBufB = Buffer.from(expectedSig);
    if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
      return { ok: false };
    }
    let parsed: SignedOAuthStatePayload;
    try {
      parsed = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8'),
      ) as SignedOAuthStatePayload;
    } catch {
      return { ok: false };
    }
    if (!parsed.id || !parsed.nonceHash || typeof parsed.exp !== 'number') {
      return { ok: false };
    }
    if (parsed.exp <= now) return { ok: false };
    if (usedStates.has(parsed.id)) return { ok: false };
    usedStates.set(parsed.id, parsed.exp); // Single-use guard
    pendingStates.delete(parsed.id);

    const expectedBuf = Buffer.from(parsed.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    const match =
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
    if (!match) return { ok: false };
    const flow: OAuthFlowMode = parsed.flow === 'redirect' ? 'redirect' : 'popup';
    const safeRedirectUri =
      typeof parsed.redirectUri === 'string' && /^https?:\/\//i.test(parsed.redirectUri)
        ? parsed.redirectUri
        : undefined;
    return {
      ok: true,
      linkUid: parsed.linkUid,
      flow,
      ...(safeRedirectUri ? { redirectUri: safeRedirectUri } : {}),
    };
  }

  return { ok: false };
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  sessionToken?: string,
  options?: { successPath?: string; errorPath?: string },
): string {
  const safeError = (errorMessage || 'Authentication failed. Please try again.').slice(0, 220);
  const successPath = options?.successPath || '/chat';
  const errorBase = options?.errorPath || '/login';
  const fallbackTarget = success
    ? successPath
    : `${errorBase}?auth_error=${encodeURIComponent(safeError)}`;
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', ...(sessionToken ? { token: sessionToken } : {}) }
    : { type: 'OAUTH_AUTH_ERROR', error: safeError };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeTarget = JSON.stringify(fallbackTarget).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Sign-in successful. Opening your OA AI dashboard...'
    : 'Authentication failed. Redirecting back to sign in...';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>OA AI Sign-In</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#060911;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        var target = ${safeTarget};
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(msg, window.location.origin);
          } catch (e) {}
          try {
            window.close();
          } catch (e) {}
          setTimeout(function () {
            window.location.replace(target);
          }, 400);
        } else {
          window.location.replace(target);
        }
      })();
    </script>
    <p style="font-size:14px;color:#8ea5c2;">${statusText}</p>
    <p style="font-size:12px;margin-top:12px;"><a href="${fallbackTarget.replace(/"/g, '&quot;')}" style="color:#38bdf8;">Continue</a></p>
  </body>
</html>`;
}
