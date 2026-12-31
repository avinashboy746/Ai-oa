import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  getProviderStatuses,
  streamOAResponse,
  synthesizeSpeechBase64,
  testProviderConnection,
  transcribeAudioBase64,
  type ChatTurnInput,
} from './server/aiAdapters.ts';
import { validateAndCleanJsonl } from './server/datasetValidator.ts';
import { isFirebaseAuthConfigured, verifyFirebaseIdToken } from './server/firebaseVerify.ts';
import {
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  getRedirectUri,
  renderOAuthCallbackHtml,
} from './server/oauthHelpers.ts';
import {
  createRateLimiter,
  sanitizeStringInput,
  securityHeaders,
  validateSafeExternalEndpoint,
} from './server/security.ts';
import {
  appendAuditLog,
  bootstrapFirstAdmin,
  consumePasswordResetToken,
  createPasswordResetToken,
  createSession,
  decryptApiKey,
  encryptApiKey,
  findMessageByClientId,
  findOrCreateOAuthUser,
  getDb,
  getTodayDateKey,
  getUserFromAuthHeader,
  getUserFromSessionToken,
  getUserPublicAiConfig,
  hashPassword,
  isAdminSetupRequired,
  isValidEmail,
  linkDiscordToUser,
  loginAccount,
  makeInitials,
  maskApiKey,
  newId,
  refreshSession,
  registerAccount,
  resetDailyIfNeeded,
  resetDefaults,
  resolveUserAiOverride,
  revokeSession,
  sanitizeUsername,
  saveDb,
  signSessionToken,
  toPublicReview,
  toPublicUser,
  upsertAssistantMessageCheckpoint,
  verifyPassword,
  type StoredMediaFile,
  type StoredUser,
  type StoredUserAiConfig,
} from './server/store.ts';
import type {
  ChatAttachment,
  DatasetBatchRecord,
  ModelBenchmarkResponse,
  ModelBenchmarkStats,
  ModelEngineHealth,
  ModelId,
  ModelLiveBenchmarkResult,
  PlanId,
  ProviderId,
  ThinkingLevel,
  TrainingJobRecord,
  UserAiProviderMode,
} from './src/types/oa.ts';

const app = express();
app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(cookieParser());

const SESSION_COOKIE_NAME = 'oa_session';
const UPLOADS_DIR = process.env['VERCEL']
  ? path.join('/tmp', '.oa_data', 'uploads')
  : path.resolve('.oa_data', 'uploads');

function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true, mode: 0o700 });
  }
}

function isSecureRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '').toLowerCase();
  return proto.includes('https') || req.secure;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = 60 * 60 * 24 * 30;
  const isVercelSameOrigin = Boolean(process.env['VERCEL']);
  if (isSecureRequest(req)) {
    // On same-origin production (Vercel), SameSite=Lax is rock-solid across all mobile browsers.
    // On cross-origin iframe previews (AI Studio), unpartitioned SameSite=None is required so
    // OAuth popups (Discord) and the preview iframe share the exact same cookie jar.
    const attrs = isVercelSameOrigin
      ? 'HttpOnly; Secure; SameSite=Lax'
      : 'HttpOnly; Secure; SameSite=None';
    res.append(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; ${attrs}`,
    );
  } else {
    res.append(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax`,
    );
  }
}

function clearSessionCookie(req: Request, res: Response): void {
  if (isSecureRequest(req)) {
    res.append('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
    res.append('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None`);
  } else {
    res.append('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  }
}

// Verify Origin matches Host (or custom header X-Requested-With) for cookie-authenticated mutations
app.use((req: Request, res: Response, next: NextFunction) => {
  if (
    req.method === 'GET' ||
    req.method === 'HEAD' ||
    req.method === 'OPTIONS' ||
    !req.path.startsWith('/api/')
  ) {
    next();
    return;
  }
  const hasSessionCookie = Boolean(req.cookies?.[SESSION_COOKIE_NAME]);
  if (!hasSessionCookie) {
    next();
    return;
  }
  if (req.headers['x-requested-with'] === 'oa-ai') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!origin || !host) {
    next();
    return;
  }
  try {
    const originHost = new URL(origin).host;
    if (originHost === host) {
      next();
      return;
    }
  } catch {
    // Reject malformed Origin
  }
  res.status(403).json({ error: 'Cross-site request blocked.' });
});
app.post(
  '/api/audio/transcribe',
  express.json({ limit: '10mb' }),
  (req: Request, res: Response, next) => {
    void (async () => {
      try {
        await handleAudioTranscribe(req, res);
      } catch (err) {
        next(err);
      }
    })();
  },
);
app.post(
  '/api/media/upload',
  express.json({ limit: '36mb' }),
  (req: Request, res: Response, next) => {
    void (async () => {
      try {
        await handleMediaUpload(req, res);
      } catch (err) {
        next(err);
      }
    })();
  },
);
app.use(express.json({ limit: '2mb' }));

// Initialize local persistent store on startup
getDb();

const chatLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 40,
  keyPrefix: 'chat',
});

const authLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'auth',
});

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
]);

async function handleAudioTranscribe(req: Request, res: Response): Promise<void> {
  const user = requireAuth(req, res);
  if (!user) return;
  let limited = false;
  await new Promise<void>((resolve) => {
    chatLimiter(req, res, () => {
      resolve();
    });
    if (res.headersSent) {
      limited = true;
      resolve();
    }
  });
  if (limited || res.headersSent) return;

  const body = (req.body ?? {}) as {
    audioBase64?: unknown;
    mimeType?: unknown;
    language?: unknown;
  };
  if (typeof body.audioBase64 !== 'string' || !body.audioBase64.trim()) {
    res.status(400).json({ error: 'Audio data is required.' });
    return;
  }
  const cleanBase64 = body.audioBase64.replace(/^data:audio\/[^;]+;base64,/, '').trim();
  if (cleanBase64.length > 8_000_000) {
    res.status(413).json({ error: 'Audio clip is too long. Please keep recordings under 1 minute.' });
    return;
  }
  const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
  const mimeType = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/webm';
  const language = body.language === 'hi-IN' ? 'hi-IN' : 'en-US';

  try {
    const text = await transcribeAudioBase64(cleanBase64, mimeType, language);
    res.json({ text });
  } catch (err) {
    console.error('Audio transcription failed:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to transcribe audio right now.',
    });
  }
}

app.post(
  '/api/audio/speak',
  express.json({ limit: '64kb' }),
  chatLimiter,
  async (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = (req.body ?? {}) as { text?: unknown; language?: unknown };
  if (typeof body.text !== 'string' || !body.text.trim()) {
    res.status(400).json({ error: 'Text is required for speech playback.' });
    return;
  }

  const language = body.language === 'hi-IN' ? 'hi-IN' : 'en-US';
  try {
    const result = await synthesizeSpeechBase64(body.text.slice(0, 6000), language);
    res.json(result);
  } catch (err) {
    console.error('Audio synthesis failed:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to generate speech right now.',
    });
  }
});

function extractSessionTokens(req: Request): string[] {
  const tokens: string[] = [];
  const seen = new Set<string>();
  const add = (raw?: string) => {
    if (!raw || typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (trimmed.length >= 20 && !seen.has(trimmed)) {
      seen.add(trimmed);
      tokens.push(trimmed);
    }
  };

  // Prefer all cookies parsed from raw Cookie header in reverse order (newest appended last)
  const cookieHeader = req.headers.cookie;
  if (typeof cookieHeader === 'string' && cookieHeader.includes(`${SESSION_COOKIE_NAME}=`)) {
    const parts = cookieHeader.split(';');
    for (let i = parts.length - 1; i >= 0; i--) {
      const part = parts[i].trim();
      if (!part.startsWith(`${SESSION_COOKIE_NAME}=`)) continue;
      const rawVal = part.slice(SESSION_COOKIE_NAME.length + 1);
      try {
        add(decodeURIComponent(rawVal));
      } catch {
        add(rawVal);
      }
    }
  }
  add(req.cookies?.[SESSION_COOKIE_NAME]);
  return tokens;
}

function getAuthenticatedUser(req: Request): StoredUser | null {
  for (const cookieToken of extractSessionTokens(req)) {
    const fromCookie = getUserFromSessionToken(cookieToken);
    if (fromCookie) return fromCookie;
  }
  return getUserFromAuthHeader(req.headers.authorization);
}

function requireAuth(req: Request, res: Response): StoredUser | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return null;
  }
  return user;
}

function requireAdmin(req: Request, res: Response): StoredUser | null {
  const user = requireAuth(req, res);
  if (!user) return null;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return null;
  }
  return user;
}

function isSafeUrl(val: string): boolean {
  return val === '' || val.startsWith('https://') || val.startsWith('http://');
}

// ---------- Health & Public Catalog ----------
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'oa-ai' });
});

app.get('/api/catalog', (_req: Request, res: Response) => {
  const db = getDb();
  const plans = Object.values(db.plans).sort((a, b) => a.monthlyPrice - b.monthlyPrice);
  const plugins = Object.values(db.plugins).filter((p) => p.approved);
  const modelConfigs = Object.values(db.modelConfigs);
  res.json({
    plans,
    plugins,
    modelConfigs,
    settings: db.settings,
  });
});

// ---------- Public Reviews & Ratings ----------
app.get('/api/reviews', (req: Request, res: Response) => {
  const db = getDb();
  const viewer = getAuthenticatedUser(req);
  const all = Object.values(db.reviews).sort(
    (a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt),
  );
  const breakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const r of all) {
    const star = Math.min(5, Math.max(1, Math.round(r.rating)));
    breakdown[star] = (breakdown[star] || 0) + 1;
    sum += star;
  }
  const totalCount = all.length;
  const averageRating = totalCount > 0 ? Math.round((sum / totalCount) * 10) / 10 : 0;

  res.json({
    reviews: all.slice(0, 60).map((r) => toPublicReview(r, viewer?.uid)),
    averageRating,
    totalCount,
    ratingBreakdown: breakdown,
  });
});

app.post('/api/reviews', chatLimiter, (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const body = (req.body ?? {}) as {
    rating?: unknown;
    comment?: unknown;
    modelTag?: unknown;
  };
  const ratingNum = Number(body.rating);
  if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    res.status(400).json({ error: 'Please select a star rating between 1 and 5.' });
    return;
  }
  const rating = Math.round(ratingNum);
  const comment = sanitizeStringInput(body.comment, 600);
  if (comment.length < 4) {
    res.status(400).json({ error: 'Please write a short review (at least 4 characters).' });
    return;
  }
  const modelTag: ModelId = body.modelTag === 'OA_AI_V2' ? 'OA_AI_V2' : 'OA_AI_V1';

  const db = getDb();
  const now = new Date().toISOString();
  const existing = Object.values(db.reviews).find((r) => r.ownerId === user.uid);
  const id = existing ? existing.id : newId();

  const saved = {
    id,
    ownerId: user.uid,
    displayName: user.displayName || user.username,
    initials: user.initials || makeInitials(user.displayName || user.username),
    rating,
    comment,
    modelTag,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  db.reviews[id] = saved;
  appendAuditLog(user.uid, existing ? 'update_review' : 'create_review', 'review', id, `Rated ${rating}/5 (${modelTag})`);
  saveDb();

  res.status(existing ? 200 : 201).json({ review: toPublicReview(saved, user.uid) });
});

app.delete('/api/reviews/:id', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const id = String(req.params.id);
  const review = db.reviews[id];
  if (!review) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }
  if (review.ownerId !== user.uid && user.role !== 'admin') {
    res.status(403).json({ error: 'You can only delete your own review.' });
    return;
  }
  delete db.reviews[id];
  appendAuditLog(user.uid, 'delete_review', 'review', id, 'Removed review');
  saveDb();
  res.json({ ok: true });
});

// ---------- OA Login (Username/Email + Password), Registration & Logout ----------
app.post('/api/auth/register', authLimiter, (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const body = (req.body ?? {}) as { username?: unknown; email?: unknown; password?: unknown };
  const username = typeof body.username === 'string' ? body.username.trim().slice(0, 64) : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (username.length < 2) {
    res.status(400).json({ error: 'Username must be at least 2 characters long.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }
  const result = registerAccount({ username, email, password });
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  const sessionToken = createSession(result.user.uid);
  setSessionCookie(req, res, sessionToken);
  res.status(201).json({ user: result.user, token: sessionToken });
});

app.post('/api/auth/login', authLimiter, (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const body = (req.body ?? {}) as { identifier?: unknown; email?: unknown; password?: unknown };
  const rawIdentifier =
    typeof body.identifier === 'string'
      ? body.identifier
      : typeof body.email === 'string'
        ? body.email
        : '';
  const identifier = rawIdentifier.trim().slice(0, 254);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!identifier || !password || password.length > 128) {
    res.status(400).json({ error: 'Please enter your username/email and password.' });
    return;
  }
  const result = loginAccount(identifier, password);
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  const sessionToken = createSession(result.user.uid);
  setSessionCookie(req, res, sessionToken);
  res.json({ user: result.user, token: sessionToken });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  for (const token of extractSessionTokens(req)) {
    revokeSession(token);
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    revokeSession(authHeader.slice(7).trim());
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------- Social Auth: Provider Status, Direct Google OAuth 2.0, Firebase Google Fallback & Discord OAuth 2.0 ----------
const DISCORD_AUTHORIZE_URL = 'https://discord.com/api/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_USER_URL = 'https://discord.com/api/users/@me';
const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

function getDiscordStateCookieOptions(req: Request) {
  const secure = isSecureRequest(req);
  const isVercelSameOrigin = Boolean(process.env['VERCEL']);
  return {
    httpOnly: true,
    secure,
    sameSite: (secure && !isVercelSameOrigin ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };
}

function isDirectGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env['GOOGLE_CLIENT_ID']?.trim() && process.env['GOOGLE_CLIENT_SECRET']?.trim(),
  );
}

app.get('/api/auth/providers', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const discordConfigured = Boolean(
    process.env['DISCORD_CLIENT_ID']?.trim() && process.env['DISCORD_CLIENT_SECRET']?.trim(),
  );
  const googleOAuthConfigured = isDirectGoogleOAuthConfigured();
  res.json({
    google: googleOAuthConfigured || isFirebaseAuthConfigured(),
    googleOAuth: googleOAuthConfigured,
    googleRedirectUri: getRedirectUri('/auth/google/callback', reqHost),
    discord: discordConfigured,
    discordRedirectUri: getRedirectUri('/auth/callback', reqHost),
    passwordAuth: true,
  });
});

app.get('/api/auth/google/url', authLimiter, (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
  const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    res.status(500).json({
      error:
        'Direct Google login is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in environment variables.',
    });
    return;
  }

  const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const redirectUri = getRedirectUri('/auth/google/callback', reqHost);
  const flow = req.query['flow'] === 'redirect' ? 'redirect' : 'popup';
  const { state, nonce } = createOAuthState({ flow, redirectUri });
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...getDiscordStateCookieOptions(req),
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    include_granted_scopes: 'true',
    state,
    prompt: 'select_account',
  });
  res.json({ url: `${GOOGLE_AUTHORIZE_URL}?${params.toString()}`, flow, redirectUri });
});

app.get(['/auth/google/callback', '/auth/google/callback/'], async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, getDiscordStateCookieOptions(req));

  const stateCheck = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateCheck.ok) {
    if (!stateCheck.ok) {
      console.warn('[OA AI] Google OAuth state validation failed:', {
        hasState: Boolean(state),
        hasCode: Boolean(code),
        hasStateCookie: Boolean(stateNonce),
        hasError: Boolean(error),
      });
    }
    const reason =
      error === 'access_denied'
        ? 'Google login was cancelled.'
        : error ||
          'Invalid or expired Google login session. Please open the site directly in your browser and try again.';
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, reason));
    return;
  }

  const isRedirectFlow = stateCheck.flow === 'redirect';
  const sendSuccess = (sessionToken: string) => {
    if (isRedirectFlow) {
      res.redirect(302, '/chat');
      return;
    }
    res
      .type('html')
      .send(
        renderOAuthCallbackHtml(true, undefined, sessionToken, {
          successPath: '/chat',
          errorPath: '/login',
        }),
      );
  };
  const sendFailure = (statusCode: number, message: string) => {
    const safeMsg = message.slice(0, 220);
    if (isRedirectFlow) {
      res.redirect(302, `/login?auth_error=${encodeURIComponent(safeMsg)}`);
      return;
    }
    res
      .status(statusCode)
      .type('html')
      .send(
        renderOAuthCallbackHtml(false, safeMsg, undefined, {
          successPath: '/chat',
          errorPath: '/login',
        }),
      );
  };

  const clientId = process.env['GOOGLE_CLIENT_ID']?.trim() || '';
  const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim() || '';
  if (!clientId || !clientSecret) {
    sendFailure(500, 'Google OAuth credentials are missing on the server.');
    return;
  }

  const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const redirectUri = stateCheck.redirectUri || getRedirectUri('/auth/google/callback', reqHost);

  try {
    const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenResp.ok || !tokenData.access_token) {
      const gErr = `${tokenData.error || ''} ${tokenData.error_description || ''}`.trim();
      throw new Error(gErr || 'Google token exchange failed');
    }

    const userResp = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const googleUser = (await userResp.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };
    if (!userResp.ok || !googleUser.sub || !googleUser.email) {
      throw new Error('Could not read Google account profile.');
    }
    if (googleUser.email_verified !== true) {
      sendFailure(403, 'Your Google account email must be verified to sign in.');
      return;
    }

    const result = findOrCreateOAuthUser({
      provider: 'google',
      providerId: googleUser.sub,
      email: googleUser.email,
      emailVerified: true,
      displayName: googleUser.name || googleUser.email.split('@')[0] || 'Google User',
      avatarUrl: typeof googleUser.picture === 'string' ? googleUser.picture : undefined,
    });
    if ('error' in result) {
      sendFailure(result.status, result.error);
      return;
    }

    const sessionToken = createSession(result.user.uid);
    setSessionCookie(req, res, sessionToken);
    sendSuccess(sessionToken);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    console.error('[OA AI] Google OAuth callback error:', rawMsg || err);
    let userMsg = 'Google sign-in failed. Please try again.';
    if (/redirect_uri_mismatch/i.test(rawMsg)) {
      userMsg = `Google redirect URI mismatch. Add ${redirectUri} to Authorized Redirect URIs in Google Cloud Console.`;
    } else if (/invalid_client/i.test(rawMsg)) {
      userMsg = 'Google OAuth Client ID or Client Secret is invalid. Verify your server environment variables.';
    } else if (/invalid_grant/i.test(rawMsg)) {
      userMsg = 'Google sign-in code expired or was already used. Please tap Continue with Google again.';
    }
    sendFailure(500, userMsg);
  }
});

app.post('/api/auth/firebase', authLimiter, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const body = (req.body ?? {}) as { idToken?: unknown };
  const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
  if (!idToken || idToken.length > 8192) {
    res.status(400).json({ error: 'A valid Google sign-in token is required.' });
    return;
  }
  if (!isFirebaseAuthConfigured()) {
    res.status(503).json({ error: 'Firebase Google Sign-In is not configured on the server.' });
    return;
  }
  try {
    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded.email || decoded.email_verified !== true) {
      res.status(403).json({ error: 'Your Google account email must be verified to sign in.' });
      return;
    }
    const result = findOrCreateOAuthUser({
      provider: 'google',
      providerId: decoded.uid,
      email: decoded.email,
      emailVerified: true,
      displayName: decoded.name || decoded.email.split('@')[0] || 'Google User',
      avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : undefined,
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const sessionToken = createSession(result.user.uid);
    setSessionCookie(req, res, sessionToken);
    res.json({ user: result.user, token: sessionToken });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    console.error('[OA AI] Firebase token verification failed:', rawMsg || err);
    let userMsg = 'Google sign-in could not be verified. Please try again.';
    if (/audience mismatch|issuer mismatch/i.test(rawMsg)) {
      userMsg = 'Google sign-in project mismatch detected on server. Remove any old FIREBASE_PROJECT_ID env var in Vercel and redeploy.';
    } else if (/expired/i.test(rawMsg)) {
      userMsg = 'Your Google sign-in token expired. Please tap Continue with Google again.';
    } else if (/public certificate|fetch/i.test(rawMsg)) {
      userMsg = 'Could not reach Google verification servers right now. Please try again.';
    }
    res.status(401).json({ error: userMsg });
  }
});

app.get(['/api/auth/discord/url', '/api/auth/url'], authLimiter, (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const clientId = process.env['DISCORD_CLIENT_ID']?.trim();
  const clientSecret = process.env['DISCORD_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    res.status(500).json({
      error:
        'Discord login is not configured yet. Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in environment variables.',
    });
    return;
  }

  const shouldLink = req.query['mode'] === 'link';
  const flow = req.query['flow'] === 'redirect' ? 'redirect' : 'popup';
  const currentUser = shouldLink ? getAuthenticatedUser(req) : null;
  if (shouldLink && !currentUser) {
    res.status(401).json({ error: 'Please sign in first to link your Discord account.' });
    return;
  }

  const { state, nonce } = createOAuthState({ linkUid: currentUser?.uid, flow });
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...getDiscordStateCookieOptions(req),
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: 'identify email',
    state,
  });
  res.json({ url: `${DISCORD_AUTHORIZE_URL}?${params.toString()}`, flow });
});

app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, getDiscordStateCookieOptions(req));

  const stateCheck = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateCheck.ok) {
    if (!stateCheck.ok) {
      console.warn('[OA AI] Discord OAuth state validation failed:', {
        hasState: Boolean(state),
        hasCode: Boolean(code),
        hasStateCookie: Boolean(stateNonce),
        hasError: Boolean(error),
      });
    }
    const reason =
      error === 'access_denied'
        ? 'Discord login was cancelled.'
        : error ||
          'Invalid or expired Discord login session. Please open the site directly in your browser and try again.';
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, reason));
    return;
  }

  const isRedirectFlow = stateCheck.flow === 'redirect';
  const isLinkFlow = Boolean(stateCheck.linkUid);
  const successPath = isLinkFlow ? '/profile' : '/chat';
  const errorPath = isLinkFlow ? '/profile' : '/login';

  const sendSuccess = (sessionToken: string) => {
    if (isRedirectFlow) {
      res.redirect(302, successPath);
      return;
    }
    res
      .type('html')
      .send(
        renderOAuthCallbackHtml(true, undefined, sessionToken, { successPath, errorPath }),
      );
  };

  const sendFailure = (statusCode: number, message: string) => {
    const safeMsg = message.slice(0, 220);
    if (isRedirectFlow) {
      res.redirect(302, `${errorPath}?auth_error=${encodeURIComponent(safeMsg)}`);
      return;
    }
    res
      .status(statusCode)
      .type('html')
      .send(renderOAuthCallbackHtml(false, safeMsg, undefined, { successPath, errorPath }));
  };

  const clientId = process.env['DISCORD_CLIENT_ID']?.trim() || '';
  const clientSecret = process.env['DISCORD_CLIENT_SECRET']?.trim() || '';
  if (!clientId || !clientSecret) {
    sendFailure(500, 'Discord OAuth credentials are missing on the server.');
    return;
  }

  try {
    const tokenResp = await fetch(DISCORD_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Discord token exchange failed');
    }

    const userResp = await fetch(DISCORD_USER_URL, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const discordUser = (await userResp.json()) as {
      id?: string;
      username?: string;
      global_name?: string | null;
      avatar?: string | null;
      email?: string | null;
      verified?: boolean;
    };
    if (!userResp.ok || !discordUser.id || !discordUser.username) {
      throw new Error('Could not read Discord profile.');
    }

    const avatarUrl = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=256`
      : undefined;
    const displayName = discordUser.global_name || discordUser.username;

    if (stateCheck.linkUid) {
      const linked = linkDiscordToUser(stateCheck.linkUid, {
        id: discordUser.id,
        username: discordUser.username,
        avatarUrl,
      });
      if ('error' in linked) {
        sendFailure(linked.status, linked.error);
        return;
      }
      const sessionToken = createSession(linked.user.uid);
      setSessionCookie(req, res, sessionToken);
      sendSuccess(sessionToken);
      return;
    }

    const emailVerified = Boolean(discordUser.email && discordUser.verified);
    const email = emailVerified
      ? String(discordUser.email)
      : `discord-${discordUser.id}@discord.local`;

    const result = findOrCreateOAuthUser({
      provider: 'discord',
      providerId: discordUser.id,
      email,
      emailVerified,
      displayName,
      discordUsername: discordUser.username,
      avatarUrl,
    });
    if ('error' in result) {
      sendFailure(result.status, result.error);
      return;
    }

    const sessionToken = createSession(result.user.uid);
    setSessionCookie(req, res, sessionToken);
    sendSuccess(sessionToken);
  } catch (err) {
    console.error('[OA AI] Discord OAuth callback error:', err);
    // Avoid 502/503/504: AI Studio's Nginx proxy intercepts them with warmup.html.
    sendFailure(500, 'Discord sign-in failed. Please verify your redirect URI and try again.');
  }
});

app.post('/api/auth/discord/disconnect', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  if (user.authProvider === 'discord' && !user.googleUid) {
    res.status(400).json({
      error: 'You cannot disconnect Discord because it is your only sign-in method.',
    });
    return;
  }
  delete user.discordId;
  delete user.discordUsername;
  delete user.discordAvatar;
  delete user.discordConnectedAt;
  user.updatedAt = new Date().toISOString();
  appendAuditLog(user.uid, 'discord_disconnected', 'user', user.uid, 'Disconnected Discord account');
  saveDb();
  res.json({ user: toPublicUser(user) });
});

app.get('/api/auth/session', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const cookieTokens = extractSessionTokens(req);
  for (const cookieToken of cookieTokens) {
    const refreshed = refreshSession(cookieToken);
    if (refreshed) {
      if (refreshed.renewed) {
        setSessionCookie(req, res, refreshed.token || cookieToken);
      }
      resetDailyIfNeeded(refreshed.user);
      res.json({ authenticated: true, renewed: refreshed.renewed, user: toPublicUser(refreshed.user) });
      return;
    }
  }
  const user = getAuthenticatedUser(req);
  if (!user) {
    const reason = cookieTokens.length > 0 ? 'invalid_session' : 'no_cookie';
    if (process.env['VERCEL'] && reason === 'invalid_session') {
      console.warn('[OA AI] /api/auth/session rejected cookie(s):', { count: cookieTokens.length });
    }
    res.status(401).json({ authenticated: false, user: null, reason });
    return;
  }
  resetDailyIfNeeded(user);
  res.json({ authenticated: true, user: toPublicUser(user) });
});

app.post('/api/auth/refresh', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  let user: StoredUser | null = null;
  for (const cookieToken of extractSessionTokens(req)) {
    const refreshed = refreshSession(cookieToken);
    if (refreshed) {
      user = refreshed.user;
      if (refreshed.renewed) setSessionCookie(req, res, refreshed.token || cookieToken);
      break;
    }
  }
  if (!user) {
    user = getUserFromAuthHeader(req.headers.authorization);
  }
  if (!user) {
    res.status(401).json({ authenticated: false, error: 'Session expired. Please sign in again.' });
    return;
  }
  resetDailyIfNeeded(user);
  const freshToken = signSessionToken(user.uid);
  res.json({ authenticated: true, token: freshToken, user: toPublicUser(user) });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const user = requireAuth(req, res);
  if (!user) return;
  resetDailyIfNeeded(user);
  res.json({ user: toPublicUser(user) });
});

app.post('/api/auth/forgot-password', authLimiter, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { email?: unknown };
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const created = createPasswordResetToken(email);
  if (created) {
    // Log reset path strictly server-side (never leak reset tokens to unauthenticated callers)
    console.log(`[OA AI Password Reset] User: ${created.user.email} | Token: ${created.token}`);
    appendAuditLog(
      created.user.uid,
      'password_reset_requested',
      'user',
      created.user.uid,
      'Password reset token generated (30m expiry)',
    );
    saveDb();
  }
  // Always return a generic message to prevent email enumeration
  res.json({
    ok: true,
    message:
      'If an account matches that email, a single-use password reset token has been generated (valid for 30 minutes). Check your email or ask your server admin for the reset token.',
  });
});

app.post('/api/auth/reset-password', authLimiter, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { token?: unknown; newPassword?: unknown };
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (!token) {
    res.status(400).json({ error: 'Reset token is required.' });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    return;
  }
  const result = consumePasswordResetToken(token, newPassword);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  clearSessionCookie(req, res);
  res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
});

// Private full-text search across the signed-in user's own messages
app.get('/api/messages/search', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const q = sanitizeStringInput(req.query['q'], 120).toLowerCase();
  if (q.length < 2) {
    res.json({ results: [] });
    return;
  }
  const db = getDb();
  const results = Object.values(db.messages)
    .filter((m) => m.ownerId === user.uid && m.content.toLowerCase().includes(q))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 40)
    .map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      conversationTitle: db.conversations[m.conversationId]?.title || 'Chat',
      role: m.role,
      snippet: m.content.slice(0, 220),
      createdAt: m.createdAt,
    }));
  res.json({ results });
});

// ---------- Media Upload & Preview (Files stored safely on disk outside DB JSON; maps to R2 in Cloudflare) ----------
const ALLOWED_MEDIA_MIMES: Record<string, { kind: 'image' | 'video' | 'document'; maxBytes: number }> = {
  'image/png': { kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'image/jpeg': { kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'image/webp': { kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'image/gif': { kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'video/mp4': { kind: 'video', maxBytes: 25 * 1024 * 1024 },
  'video/webm': { kind: 'video', maxBytes: 25 * 1024 * 1024 },
  'application/pdf': { kind: 'document', maxBytes: 15 * 1024 * 1024 },
  'text/plain': { kind: 'document', maxBytes: 5 * 1024 * 1024 },
  'text/markdown': { kind: 'document', maxBytes: 5 * 1024 * 1024 },
  'application/json': { kind: 'document', maxBytes: 5 * 1024 * 1024 },
};

app.get('/api/media', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const files = Object.values(db.mediaFiles)
    .filter((f) => f.ownerId === user.uid)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 100)
    .map((f) => ({
      id: f.id,
      originalName: f.originalName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      kind: f.kind,
      url: `/api/media/${f.id}/file`,
      createdAt: f.createdAt,
    }));
  res.json({ files });
});

async function handleMediaUpload(req: Request, res: Response): Promise<void> {
  const user = requireAuth(req, res);
  if (!user) return;
  let limited = false;
  await new Promise<void>((resolve) => {
    chatLimiter(req, res, () => {
      resolve();
    });
    if (res.headersSent) {
      limited = true;
      resolve();
    }
  });
  if (limited || res.headersSent) return;

  const body = (req.body ?? {}) as {
    filename?: unknown;
    mimeType?: unknown;
    dataBase64?: unknown;
    conversationId?: unknown;
  };
  const rawMime =
    typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
  const rule = ALLOWED_MEDIA_MIMES[rawMime];
  if (!rule) {
    res.status(400).json({
      error: 'Unsupported file type. Allowed: PNG, JPG, WebP, GIF, MP4, WebM, PDF, TXT, MD, JSON.',
    });
    return;
  }
  if (typeof body.dataBase64 !== 'string' || !body.dataBase64.trim()) {
    res.status(400).json({ error: 'File data is required.' });
    return;
  }
  const cleanB64 = body.dataBase64.replace(/^data:[^;]+;base64,/, '').trim();
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0 || buf.length > rule.maxBytes) {
    res.status(413).json({
      error: `File size exceeds the ${Math.round(rule.maxBytes / (1024 * 1024))}MB limit for ${rule.kind} files.`,
    });
    return;
  }

  ensureUploadsDir();
  const id = newId();
  const ext = rawMime.split('/')[1]?.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'bin';
  const storageKey = `${id}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, storageKey);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload path.' });
    return;
  }

  fs.writeFileSync(resolved, buf, { mode: 0o600 });
  const safeName = sanitizeStringInput(body.filename, 120).replace(/[\\/:*?"<>|]/g, '_') || storageKey;
  const convId =
    typeof body.conversationId === 'string' ? sanitizeStringInput(body.conversationId, 128) : '';

  const record: StoredMediaFile = {
    id,
    ownerId: user.uid,
    ...(convId ? { conversationId: convId } : {}),
    originalName: safeName,
    mimeType: rawMime,
    sizeBytes: buf.length,
    storageKey,
    kind: rule.kind,
    createdAt: new Date().toISOString(),
  };
  const db = getDb();
  db.mediaFiles[id] = record;
  saveDb();

  res.status(201).json({
    file: {
      id: record.id,
      originalName: record.originalName,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      kind: record.kind,
      url: `/api/media/${record.id}/file`,
      createdAt: record.createdAt,
    },
  });
}

app.get('/api/media/:id/file', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const record = db.mediaFiles[String(req.params.id)];
  if (!record || (record.ownerId !== user.uid && user.role !== 'admin')) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, record.storageKey);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const safeDisp = record.kind === 'document' && record.mimeType !== 'application/pdf' ? 'attachment' : 'inline';
  res.setHeader('Content-Type', record.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `${safeDisp}; filename="${record.originalName.replace(/["\r\n]/g, '')}"`);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  fs.createReadStream(resolved).pipe(res);
});

app.delete('/api/media/:id', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const record = db.mediaFiles[String(req.params.id)];
  if (!record || (record.ownerId !== user.uid && user.role !== 'admin')) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, record.storageKey);
  if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
  delete db.mediaFiles[record.id];
  saveDb();
  res.json({ ok: true });
});

app.patch('/api/auth/profile', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const body = (req.body ?? {}) as {
    displayName?: unknown;
    username?: unknown;
    bio?: unknown;
    avatarUrl?: unknown;
    theme?: unknown;
  };

  if (typeof body.displayName === 'string' && body.displayName.trim()) {
    user.displayName = sanitizeStringInput(body.displayName, 80);
    user.initials = makeInitials(user.displayName);
  }
  if (typeof body.username === 'string' && body.username.trim()) {
    const candidate = sanitizeUsername(body.username.trim());
    const taken = Object.values(db.users).some(
      (other) => other.uid !== user.uid && other.username.toLowerCase() === candidate.toLowerCase(),
    );
    if (taken) {
      res.status(409).json({ error: 'That username is already in use by another account.' });
      return;
    }
    user.username = candidate;
  }
  if (typeof body.bio === 'string') {
    user.bio = sanitizeStringInput(body.bio, 300);
  }
  if (typeof body.avatarUrl === 'string') {
    const cleanUrl = body.avatarUrl.trim().slice(0, 500);
    user.avatarUrl = isSafeUrl(cleanUrl) ? cleanUrl : '';
  }
  if (body.theme === 'dark' || body.theme === 'light') {
    user.theme = body.theme;
  }
  user.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ user: toPublicUser(user) });
});

app.post('/api/auth/change-password', authLimiter, (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const body = (req.body ?? {}) as { currentPassword?: unknown; newPassword?: unknown };
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!verifyPassword(currentPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    return;
  }

  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ ok: true });
});

app.get('/api/auth/ai-config', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ config: getUserPublicAiConfig(user) });
});

app.put('/api/auth/ai-config', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = (req.body ?? {}) as {
    activeProvider?: unknown;
    openai?: { enabled?: unknown; apiKey?: unknown; clearKey?: unknown; model?: unknown };
    anthropic?: { enabled?: unknown; apiKey?: unknown; clearKey?: unknown; model?: unknown };
    custom?: {
      enabled?: unknown;
      apiKey?: unknown;
      clearKey?: unknown;
      model?: unknown;
      endpoint?: unknown;
    };
  };

  const existing: StoredUserAiConfig = user.aiConfig ?? {
    activeProvider: 'default',
    openai: { enabled: false, model: 'gpt-4o-mini' },
    anthropic: { enabled: false, model: 'claude-sonnet-4-20250514' },
    custom: { enabled: false, model: '', endpoint: '' },
  };

  const next: StoredUserAiConfig = {
    activeProvider: existing.activeProvider,
    openai: { ...existing.openai },
    anthropic: { ...existing.anthropic },
    custom: { ...existing.custom },
  };

  const applyKeyUpdate = (
    target: { apiKeyEnc?: string; keyHint?: string },
    input?: { apiKey?: unknown; clearKey?: unknown },
  ) => {
    if (!input) return;
    if (input.clearKey === true) {
      delete target.apiKeyEnc;
      delete target.keyHint;
      return;
    }
    if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
      const cleanKey = input.apiKey.trim().slice(0, 512);
      target.apiKeyEnc = encryptApiKey(cleanKey);
      target.keyHint = maskApiKey(cleanKey);
    }
  };

  if (body.openai && typeof body.openai === 'object') {
    if (typeof body.openai.enabled === 'boolean') next.openai.enabled = body.openai.enabled;
    if (typeof body.openai.model === 'string') {
      next.openai.model = sanitizeStringInput(body.openai.model, 100) || 'gpt-4o-mini';
    }
    applyKeyUpdate(next.openai, body.openai);
  }

  if (body.anthropic && typeof body.anthropic === 'object') {
    if (typeof body.anthropic.enabled === 'boolean') {
      next.anthropic.enabled = body.anthropic.enabled;
    }
    if (typeof body.anthropic.model === 'string') {
      next.anthropic.model =
        sanitizeStringInput(body.anthropic.model, 100) || 'claude-sonnet-4-20250514';
    }
    applyKeyUpdate(next.anthropic, body.anthropic);
  }

  if (body.custom && typeof body.custom === 'object') {
    if (typeof body.custom.enabled === 'boolean') next.custom.enabled = body.custom.enabled;
    if (typeof body.custom.model === 'string') {
      next.custom.model = sanitizeStringInput(body.custom.model, 120);
    }
    if (typeof body.custom.endpoint === 'string') {
      const rawEndpoint = body.custom.endpoint.trim().slice(0, 300);
      if (rawEndpoint) {
        const safeUrl = validateSafeExternalEndpoint(rawEndpoint);
        if (!safeUrl) {
          res.status(400).json({
            error:
              'Custom endpoint must be a valid public http(s) URL. Localhost and private IP addresses are blocked on the server.',
          });
          return;
        }
        next.custom.endpoint = rawEndpoint;
      } else {
        next.custom.endpoint = '';
      }
    }
    applyKeyUpdate(next.custom, body.custom);
  }

  const validModes: UserAiProviderMode[] = ['default', 'openai', 'anthropic', 'custom'];
  if (validModes.includes(body.activeProvider as UserAiProviderMode)) {
    const mode = body.activeProvider as UserAiProviderMode;
    if (mode === 'openai' && (!next.openai.enabled || !next.openai.apiKeyEnc)) {
      res.status(400).json({ error: 'Enable OpenAI and enter an API key before activating it.' });
      return;
    }
    if (mode === 'anthropic' && (!next.anthropic.enabled || !next.anthropic.apiKeyEnc)) {
      res
        .status(400)
        .json({ error: 'Enable Anthropic and enter an API key before activating it.' });
      return;
    }
    if (mode === 'custom' && (!next.custom.enabled || !next.custom.endpoint)) {
      res.status(400).json({
        error: 'Enable Custom Endpoint and enter a valid endpoint URL before activating it.',
      });
      return;
    }
    next.activeProvider = mode;
  }

  // Ensure activeProvider stays valid if the user just disabled it or removed its key
  if (next.activeProvider === 'openai' && (!next.openai.enabled || !next.openai.apiKeyEnc)) {
    next.activeProvider = 'default';
  } else if (
    next.activeProvider === 'anthropic' &&
    (!next.anthropic.enabled || !next.anthropic.apiKeyEnc)
  ) {
    next.activeProvider = 'default';
  } else if (
    next.activeProvider === 'custom' &&
    (!next.custom.enabled || !next.custom.endpoint)
  ) {
    next.activeProvider = 'default';
  }

  user.aiConfig = next;
  user.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ config: getUserPublicAiConfig(user) });
});

app.post('/api/auth/ai-config/test', chatLimiter, async (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = (req.body ?? {}) as {
    provider?: unknown;
    apiKey?: unknown;
    model?: unknown;
    endpoint?: unknown;
  };
  const provider = body.provider;
  if (provider !== 'openai' && provider !== 'anthropic' && provider !== 'custom') {
    res.status(400).json({ error: 'Invalid provider selected.' });
    return;
  }

  const typedKey = typeof body.apiKey === 'string' ? body.apiKey.trim().slice(0, 512) : '';
  const storedEnc = user.aiConfig?.[provider]?.apiKeyEnc;
  const apiKey = typedKey || decryptApiKey(storedEnc);
  const model =
    typeof body.model === 'string'
      ? sanitizeStringInput(body.model, 120)
      : user.aiConfig?.[provider]?.model || '';
  const endpoint =
    provider === 'custom'
      ? (typeof body.endpoint === 'string' ? body.endpoint.trim().slice(0, 300) : '') ||
        user.aiConfig?.custom?.endpoint ||
        ''
      : undefined;

  const result = await testProviderConnection({ provider, apiKey, model, endpoint });
  res.status(result.ok ? 200 : 400).json(result);
});

app.get('/api/auth/export', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const conversations = Object.values(db.conversations).filter((c) => c.ownerId === user.uid);
  const messages = Object.values(db.messages).filter((m) => m.ownerId === user.uid);
  const reviews = Object.values(db.reviews)
    .filter((r) => r.ownerId === user.uid)
    .map((r) => toPublicReview(r, user.uid));
  res.setHeader('Content-Disposition', 'attachment; filename="oa-ai-my-data.json"');
  res.json({
    exportedAt: new Date().toISOString(),
    profile: toPublicUser(user),
    conversations,
    messages,
    reviews,
  });
});

app.delete('/api/auth/account', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  for (const [cid, conv] of Object.entries(db.conversations)) {
    if (conv.ownerId === user.uid) delete db.conversations[cid];
  }
  for (const [mid, msg] of Object.entries(db.messages)) {
    if (msg.ownerId === user.uid) delete db.messages[mid];
  }
  for (const [upid, up] of Object.entries(db.userPlugins)) {
    if (up.ownerId === user.uid) delete db.userPlugins[upid];
  }
  for (const [urid, ur] of Object.entries(db.usageRecords)) {
    if (ur.ownerId === user.uid) delete db.usageRecords[urid];
  }
  for (const [rid, rev] of Object.entries(db.reviews)) {
    if (rev.ownerId === user.uid) delete db.reviews[rid];
  }
  for (const [sid, sess] of Object.entries(db.sessions)) {
    if (sess.uid === user.uid) delete db.sessions[sid];
  }
  for (const [prid, pr] of Object.entries(db.passwordResets)) {
    if (pr.uid === user.uid) delete db.passwordResets[prid];
  }
  for (const [fid, file] of Object.entries(db.mediaFiles)) {
    if (file.ownerId === user.uid) {
      const resolved = path.resolve(UPLOADS_DIR, file.storageKey);
      if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
        try {
          fs.unlinkSync(resolved);
        } catch {
          // Best-effort cleanup
        }
      }
      delete db.mediaFiles[fid];
    }
  }
  delete db.users[user.uid];
  saveDb();
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------- Conversations & Messages ----------
app.get('/api/conversations', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const list = Object.values(db.conversations)
    .filter((c) => c.ownerId === user.uid)
    .sort((a, b) => Date.parse(String(b.updatedAt || '')) - Date.parse(String(a.updatedAt || '')))
    .slice(0, 100);
  res.json({ conversations: list });
});

app.delete('/api/conversations', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  let deletedCount = 0;
  for (const [cid, conv] of Object.entries(db.conversations)) {
    if (conv.ownerId === user.uid) {
      delete db.conversations[cid];
      deletedCount += 1;
    }
  }
  for (const [mid, msg] of Object.entries(db.messages)) {
    if (msg.ownerId === user.uid) delete db.messages[mid];
  }
  saveDb();
  res.json({ ok: true, deletedCount });
});

app.post('/api/conversations', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const body = (req.body ?? {}) as {
    title?: unknown;
    model?: unknown;
    toolId?: unknown;
    lastMessagePreview?: unknown;
  };
  const now = new Date().toISOString();
  const id = newId();
  const model: ModelId = body.model === 'OA_AI_V2' ? 'OA_AI_V2' : 'OA_AI_V1';
  const conv = {
    id,
    ownerId: user.uid,
    title: sanitizeStringInput(body.title, 120) || 'New Conversation',
    model,
    toolId: sanitizeStringInput(body.toolId, 64),
    messageCount: 0,
    lastMessagePreview: sanitizeStringInput(body.lastMessagePreview, 240),
    pinned: false,
    createdAt: now,
    updatedAt: now,
  };
  db.conversations[id] = conv;
  saveDb();
  res.status(201).json({ conversation: conv });
});

app.patch('/api/conversations/:id', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const conv = db.conversations[String(req.params.id)];
  if (!conv || (conv.ownerId !== user.uid && user.role !== 'admin')) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const body = (req.body ?? {}) as {
    title?: unknown;
    pinned?: unknown;
    model?: unknown;
    toolId?: unknown;
  };
  if (typeof body.title === 'string' && body.title.trim()) {
    conv.title = sanitizeStringInput(body.title, 120);
  }
  if (typeof body.pinned === 'boolean') conv.pinned = body.pinned;
  if (body.model === 'OA_AI_V1' || body.model === 'OA_AI_V2') conv.model = body.model;
  if (typeof body.toolId === 'string') conv.toolId = sanitizeStringInput(body.toolId, 64);
  conv.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ conversation: conv });
});

app.delete('/api/conversations/:id', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const convId = String(req.params.id);
  const conv = db.conversations[convId];
  if (!conv || (conv.ownerId !== user.uid && user.role !== 'admin')) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  delete db.conversations[convId];
  for (const [mid, msg] of Object.entries(db.messages)) {
    if (msg.conversationId === convId) delete db.messages[mid];
  }
  saveDb();
  res.json({ ok: true });
});

app.get('/api/conversations/:id/messages', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const convId = String(req.params.id);
  const conv = db.conversations[convId];
  if (!conv || (conv.ownerId !== user.uid && user.role !== 'admin')) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const allMessages = Object.values(db.messages)
    .filter((m) => m.conversationId === convId)
    .sort((a, b) => Date.parse(String(a.createdAt || '')) - Date.parse(String(b.createdAt || '')));
  const rawLimit = Number(req.query['limit']);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(200, Math.floor(rawLimit)) : 150;
  const before = typeof req.query['before'] === 'string' ? req.query['before'].trim() : '';

  let sliceEnd = allMessages.length;
  if (before) {
    const idxById = allMessages.findIndex((m) => m.id === before);
    if (idxById >= 0) {
      sliceEnd = idxById;
    } else {
      const beforeMs = Date.parse(before);
      if (Number.isFinite(beforeMs)) {
        const firstAfter = allMessages.findIndex((m) => Date.parse(String(m.createdAt || '')) >= beforeMs);
        sliceEnd = firstAfter >= 0 ? firstAfter : allMessages.length;
      }
    }
  }
  const start = Math.max(0, sliceEnd - limit);
  const messages = allMessages.slice(start, sliceEnd);
  const hasMore = start > 0;
  const nextBefore = hasMore && messages.length > 0 ? messages[0].id : null;
  res.json({ messages, hasMore, totalCount: allMessages.length, nextBefore });
});

app.post('/api/conversations/:id/messages', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const convId = String(req.params.id);
  const conv = db.conversations[convId];
  if (!conv || conv.ownerId !== user.uid) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const body = (req.body ?? {}) as {
    content?: unknown;
    model?: unknown;
    clientMessageId?: unknown;
    attachments?: unknown;
  };
  const clientMessageId =
    typeof body.clientMessageId === 'string' ? sanitizeStringInput(body.clientMessageId, 80) : '';
  if (clientMessageId) {
    const duplicate = findMessageByClientId(convId, user.uid, clientMessageId);
    if (duplicate) {
      res.status(200).json({ message: duplicate, conversation: conv, deduplicated: true });
      return;
    }
  }

  const content = sanitizeStringInput(body.content, 120000);
  if (!content) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }

  // Strictly validate user-owned media attachments
  const safeAttachments: ChatAttachment[] = [];
  if (Array.isArray(body.attachments)) {
    for (const raw of body.attachments.slice(0, 6)) {
      if (!raw || typeof raw !== 'object') continue;
      const attId = typeof (raw as { id?: unknown }).id === 'string' ? (raw as { id: string }).id.trim() : '';
      const stored = db.mediaFiles[attId];
      if (!stored || stored.ownerId !== user.uid) continue;
      safeAttachments.push({
        id: stored.id,
        name: stored.originalName,
        mimeType: stored.mimeType,
        kind: stored.kind,
        url: `/api/media/${stored.id}/file`,
        sizeBytes: stored.sizeBytes,
      });
    }
  }

  const now = new Date().toISOString();
  const model: ModelId = body.model === 'OA_AI_V2' ? 'OA_AI_V2' : 'OA_AI_V1';
  const id = newId();
  const msg = {
    id,
    ownerId: user.uid,
    conversationId: convId,
    role: 'user' as const,
    content,
    model,
    ...(clientMessageId ? { clientMessageId } : {}),
    ...(safeAttachments.length > 0 ? { attachments: safeAttachments } : {}),
    createdAt: now,
    updatedAt: now,
  };
  db.messages[id] = msg;
  conv.messageCount = Object.values(db.messages).filter((m) => m.conversationId === convId).length;
  conv.lastMessagePreview = content.slice(0, 120);
  conv.model = model;
  conv.updatedAt = now;
  const saved = saveDb();
  if (!saved) {
    res.status(500).json({ error: 'Database write failed. Your message could not be saved — please retry.' });
    return;
  }
  res.status(201).json({ message: msg, conversation: conv });
});

app.patch('/api/conversations/:id/messages/:msgId', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const msg = db.messages[String(req.params.msgId)];
  if (!msg || msg.conversationId !== String(req.params.id) || msg.ownerId !== user.uid) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  const body = (req.body ?? {}) as { content?: unknown };
  const content = sanitizeStringInput(body.content, 120000);
  if (!content) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }
  msg.content = content;
  msg.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ message: msg });
});

// ---------- User Plugins ----------
app.get('/api/user-plugins', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const states = Object.values(db.userPlugins).filter((p) => p.ownerId === user.uid);
  res.json({ states });
});

app.put('/api/user-plugins/:pluginId', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const pluginId = sanitizeStringInput(String(req.params.pluginId), 64);
  if (!pluginId) {
    res.status(400).json({ error: 'Invalid plugin ID.' });
    return;
  }
  const body = (req.body ?? {}) as { installed?: unknown; enabled?: unknown };
  const id = `${user.uid}_${pluginId}`;
  const state = {
    id,
    ownerId: user.uid,
    pluginId,
    installed: Boolean(body.installed),
    enabled: Boolean(body.enabled),
    updatedAt: new Date().toISOString(),
  };
  db.userPlugins[id] = state;
  saveDb();
  res.json({ state });
});

// ---------- Enabled RAG Knowledge Docs for Chat ----------
app.get('/api/knowledge', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const docs = Object.values(db.knowledgeDocs)
    .filter((d) => d.enabled)
    .slice(0, 40);
  res.json({ docs });
});

// ---------- Model Benchmarks (V1 vs V2) ----------
function computePercentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

function buildModelBenchmarkStats(
  modelId: ModelId,
  displayName: string,
  provider: string,
  modelName: string,
  thinkingLevel: ThinkingLevel,
  entries: Array<{ latencyMs: number; tokenEstimate: number; createdAt: string }>,
): ModelBenchmarkStats {
  if (entries.length === 0) {
    return {
      modelId,
      displayName,
      provider,
      modelName,
      thinkingLevel,
      samples: 0,
      avgLatencyMs: 0,
      p50LatencyMs: 0,
      p95LatencyMs: 0,
      minLatencyMs: 0,
      maxLatencyMs: 0,
      avgTokensPerSec: 0,
      peakTokensPerSec: 0,
      avgResponseTokens: 0,
      recentSamples: [],
    };
  }

  const latencies = entries.map((e) => e.latencyMs).sort((a, b) => a - b);
  const throughputs = entries.map((e) => e.tokenEstimate / Math.max(0.1, e.latencyMs / 1000));
  const tokensList = entries.map((e) => e.tokenEstimate);

  const avgLatencyMs = Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length);
  const avgTokensPerSec = Number(
    (throughputs.reduce((s, v) => s + v, 0) / throughputs.length).toFixed(1),
  );
  const peakTokensPerSec = Number(Math.max(...throughputs).toFixed(1));
  const avgResponseTokens = Math.round(tokensList.reduce((s, v) => s + v, 0) / tokensList.length);

  const recentSamples = [...entries]
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    .slice(-12)
    .map((e) => ({
      latencyMs: Math.round(e.latencyMs),
      tokensPerSec: Number((e.tokenEstimate / Math.max(0.1, e.latencyMs / 1000)).toFixed(1)),
      tokens: e.tokenEstimate,
      createdAt: e.createdAt,
    }));

  return {
    modelId,
    displayName,
    provider,
    modelName,
    thinkingLevel,
    samples: entries.length,
    avgLatencyMs,
    p50LatencyMs: computePercentile(latencies, 50),
    p95LatencyMs: computePercentile(latencies, 95),
    minLatencyMs: Math.round(latencies[0]),
    maxLatencyMs: Math.round(latencies[latencies.length - 1]),
    avgTokensPerSec,
    peakTokensPerSec,
    avgResponseTokens,
    recentSamples,
  };
}

app.get('/api/models/benchmarks', (req: Request, res: Response) => {
  const viewer = getAuthenticatedUser(req);
  const requestedScope = req.query['scope'] === 'user' ? 'user' : 'all';
  const scope: 'all' | 'user' = requestedScope === 'user' && viewer ? 'user' : 'all';

  const db = getDb();
  const allAssistant = Object.values(db.messages).filter(
    (m) =>
      m.role === 'assistant' &&
      typeof m.latencyMs === 'number' &&
      m.latencyMs > 0 &&
      typeof m.tokenEstimate === 'number' &&
      m.tokenEstimate > 0,
  );

  const userAssistant = viewer ? allAssistant.filter((m) => m.ownerId === viewer.uid) : [];
  const source = scope === 'user' ? userAssistant : allAssistant;

  const mapEntry = (m: (typeof source)[number]) => ({
    latencyMs: m.latencyMs as number,
    tokenEstimate: m.tokenEstimate as number,
    createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
  });

  const v1Cfg = db.modelConfigs['OA_AI_V1'];
  const v2Cfg = db.modelConfigs['OA_AI_V2'];

  const payload: ModelBenchmarkResponse = {
    models: {
      OA_AI_V1: buildModelBenchmarkStats(
        'OA_AI_V1',
        v1Cfg?.displayName || 'OA AI V1',
        v1Cfg?.provider || 'gemini',
        v1Cfg?.modelName || 'gemini-3.5-flash-lite',
        v1Cfg?.thinkingLevel || 'minimal',
        source.filter((m) => m.model !== 'OA_AI_V2').map(mapEntry),
      ),
      OA_AI_V2: buildModelBenchmarkStats(
        'OA_AI_V2',
        v2Cfg?.displayName || 'OA AI V2',
        v2Cfg?.provider || 'gemini',
        v2Cfg?.modelName || 'gemini-helium',
        v2Cfg?.thinkingLevel || 'low',
        source.filter((m) => m.model === 'OA_AI_V2').map(mapEntry),
      ),
    },
    scope,
    userSamplesAvailable: userAssistant.length,
    generatedAt: new Date().toISOString(),
  };

  res.json(payload);
});

app.post('/api/models/benchmarks/run', chatLimiter, async (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;

  const db = getDb();
  const prompt =
    'In two short sentences, explain why caching makes web apps faster.';

  const runOne = async (modelId: ModelId): Promise<ModelLiveBenchmarkResult> => {
    const cfg = db.modelConfigs[modelId];
    const displayName = cfg?.displayName || (modelId === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1');
    const defaultModel = modelId === 'OA_AI_V2' ? 'gemini-helium' : 'gemini-3.5-flash-lite';
    const provider: ProviderId = cfg?.provider || 'gemini';
    const fallbackProvider: 'none' | ProviderId = cfg?.fallbackProvider || 'none';
    const modelName = cfg?.modelName || defaultModel;
    const thinkingLevel: ThinkingLevel =
      cfg?.thinkingLevel || (modelId === 'OA_AI_V2' ? 'low' : 'minimal');

    try {
      const result = await streamOAResponse({
        modelId,
        provider,
        fallbackProvider,
        modelName,
        thinkingLevel,
        systemPrompt: 'Be concise and direct.',
        messages: [{ role: 'user', content: prompt }],
        signal: AbortSignal.timeout(15000),
        onDelta: () => undefined,
      });
      const tokens = Math.max(1, Math.round(result.totalChars / 4));
      const tokensPerSec = Number(
        (tokens / Math.max(0.1, result.latencyMs / 1000)).toFixed(1),
      );
      return {
        modelId,
        displayName,
        modelUsed: result.modelUsed,
        provider: result.provider,
        ok: result.totalChars > 0,
        firstTokenMs: Math.round(result.firstTokenMs),
        latencyMs: Math.round(result.latencyMs),
        tokens,
        tokensPerSec,
      };
    } catch {
      return {
        modelId,
        displayName,
        modelUsed: modelName,
        provider,
        ok: false,
        firstTokenMs: 0,
        latencyMs: 0,
        tokens: 0,
        tokensPerSec: 0,
        error: `${displayName} did not respond within 15s.`,
      };
    }
  };

  const [v1, v2] = await Promise.all([runOne('OA_AI_V1'), runOne('OA_AI_V2')]);
  res.json({
    results: { OA_AI_V1: v1, OA_AI_V2: v2 },
    ranAt: new Date().toISOString(),
  });
});

// ---------- Provider Status & Model Engine Health ----------
app.get('/api/providers/status', (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ providers: getProviderStatuses() });
});

app.get('/api/model/health', async (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;

  const rawEndpoint = process.env['OA_MODEL_ENDPOINT']?.trim() || '';
  if (!rawEndpoint) {
    const payload: ModelEngineHealth = {
      configured: false,
      status: 'not_configured',
      error: 'Using built-in server AI right now. Set OA_MODEL_ENDPOINT later when you deploy model-engine/serve.py on a GPU/VPS.',
    };
    res.json(payload);
    return;
  }

  const safeUrl = validateSafeExternalEndpoint(rawEndpoint);
  if (!safeUrl) {
    res.json({
      configured: false,
      status: 'error',
      error: 'OA_MODEL_ENDPOINT must be a valid public HTTP/HTTPS URL.',
    } satisfies ModelEngineHealth);
    return;
  }

  const healthUrl = `${safeUrl.origin}${safeUrl.pathname.replace(/\/+$/, '').replace(/\/v1\/chat\/completions$/, '')}/health`;
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(healthUrl, { signal: controller.signal });
    clearTimeout(timer);
    const checkedLatencyMs = Date.now() - start;
    if (!resp.ok) {
      res.json({
        configured: true,
        status: 'unreachable',
        checkedLatencyMs,
        error: `Model server returned HTTP ${resp.status}.`,
      } satisfies ModelEngineHealth);
      return;
    }
    const data = (await resp.json()) as {
      status?: string;
      base_model?: string;
      model_version?: string;
      device?: string;
      adapter_loaded?: boolean;
      last_latency_ms?: number | null;
      error?: string | null;
    };
    res.json({
      configured: true,
      status: data.status === 'ready' ? 'ready' : data.status === 'loading' ? 'loading' : 'error',
      baseModel: data.base_model,
      modelVersion: data.model_version,
      device: data.device,
      adapterLoaded: Boolean(data.adapter_loaded),
      lastLatencyMs: data.last_latency_ms ?? null,
      checkedLatencyMs,
      error: data.error || undefined,
    } satisfies ModelEngineHealth);
  } catch (err) {
    res.json({
      configured: true,
      status: 'unreachable',
      checkedLatencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Unable to reach OA AI V1 model server.',
    } satisfies ModelEngineHealth);
  }
});

// ---------- Dataset Validator ----------
app.post('/api/dataset/validate', chatLimiter, (req: Request, res: Response) => {
  const user = requireAdmin(req, res);
  if (!user) return;
  const body = (req.body ?? {}) as { content?: unknown };
  if (typeof body.content !== 'string' || !body.content.trim()) {
    res.status(400).json({ error: 'JSONL content is required.' });
    return;
  }
  if (body.content.length > 1_800_000) {
    res.status(413).json({
      error:
        'Inline validation supports files up to 1.8 MB. For 150,000–200,000+ row monthly drops, run python model-engine/dataset_pipeline.py directly on your server or GPU machine.',
    });
    return;
  }
  res.json(validateAndCleanJsonl(body.content));
});

// ---------- Admin Setup & Auth Gate ----------
app.get('/api/admin/status', (_req: Request, res: Response) => {
  res.json({ setupRequired: isAdminSetupRequired() });
});

app.post('/api/admin/setup', authLimiter, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    username?: unknown;
    email?: unknown;
    password?: unknown;
  };
  const username = typeof body.username === 'string' ? body.username : '';
  const email = typeof body.email === 'string' ? body.email : '';
  const password = typeof body.password === 'string' ? body.password : '';

  const result = bootstrapFirstAdmin({ username, email, password });
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json(result);
});

// ---------- Admin Endpoints ----------
app.get('/api/admin/overview', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const users = Object.values(db.users).map((u) => toPublicUser(u));
  const reviewsArr = Object.values(db.reviews);
  const averageRating =
    reviewsArr.length > 0
      ? Math.round((reviewsArr.reduce((s, r) => s + r.rating, 0) / reviewsArr.length) * 10) / 10
      : 0;
  res.json({
    users,
    totalChats: Object.keys(db.conversations).length,
    totalMessages: users.reduce((sum, u) => sum + (u.totalMessages || 0), 0),
    reviewsCount: reviewsArr.length,
    averageRating,
    auditLogs: db.auditLogs.slice(0, 50),
    providers: getProviderStatuses(),
  });
});

app.post('/api/admin/seed-defaults', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  resetDefaults();
  appendAuditLog(admin.uid, 'seed_catalog', 'system', 'global', 'Reset default OA AI catalog');
  saveDb();
  res.json({ ok: true });
});

app.patch('/api/admin/users/:uid', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const target = db.users[String(req.params.uid)];
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const body = (req.body ?? {}) as {
    plan?: unknown;
    status?: unknown;
    email?: unknown;
    username?: unknown;
    password?: unknown;
  };
  const changes: string[] = [];

  if (typeof body.email === 'string' && body.email.trim()) {
    const cleanEmail = body.email.trim().toLowerCase();
    if (!cleanEmail.includes('@') || cleanEmail.length < 5 || cleanEmail.length > 254) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const emailTaken = Object.values(db.users).some(
      (other) => other.uid !== target.uid && other.email.toLowerCase() === cleanEmail,
    );
    if (emailTaken) {
      res.status(409).json({ error: 'That email is already assigned to another account.' });
      return;
    }
    if (target.email.toLowerCase() !== cleanEmail) {
      target.email = cleanEmail;
      changes.push('email updated');
    }
  }

  if (typeof body.username === 'string' && body.username.trim()) {
    const cleanUsername = sanitizeUsername(body.username.trim());
    const taken = Object.values(db.users).some(
      (other) => other.uid !== target.uid && other.username.toLowerCase() === cleanUsername.toLowerCase(),
    );
    if (taken) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    if (target.username !== cleanUsername) {
      target.username = cleanUsername;
      changes.push('username updated');
    }
  }

  if (typeof body.password === 'string' && body.password.length > 0) {
    if (body.password.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      return;
    }
    target.passwordHash = hashPassword(body.password);
    changes.push('password reset');
  }

  if (body.plan === 'free' || body.plan === 'premium') {
    target.plan = body.plan;
    changes.push(`plan set to ${body.plan}`);
  }
  if (body.status === 'active' || body.status === 'banned') {
    target.status = body.status;
    changes.push(`status set to ${body.status}`);
  }

  if (changes.length > 0) {
    target.updatedAt = new Date().toISOString();
    appendAuditLog(
      admin.uid,
      'admin_update_user',
      'user',
      target.uid,
      `Updated ${target.username}: ${changes.join(', ')}`,
    );
    saveDb();
  }
  res.json({ user: toPublicUser(target) });
});

app.put('/api/admin/models/:modelId', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const modelId = String(req.params.modelId);
  if (modelId !== 'OA_AI_V1' && modelId !== 'OA_AI_V2') {
    res.status(400).json({ error: 'Invalid model ID.' });
    return;
  }
  const db = getDb();
  const body = (req.body ?? {}) as Record<string, unknown>;
  const validProviders: ProviderId[] = ['oa_self_hosted', 'gemini', 'openai', 'anthropic', 'custom'];
  const provider: ProviderId = validProviders.includes(body.provider as ProviderId)
    ? (body.provider as ProviderId)
    : 'gemini';
  const fallbackProvider: 'none' | ProviderId =
    body.fallbackProvider === 'none' || validProviders.includes(body.fallbackProvider as ProviderId)
      ? (body.fallbackProvider as 'none' | ProviderId)
      : 'none';
  const validThinking: ThinkingLevel[] = ['minimal', 'low', 'medium', 'high'];
  const thinkingLevel: ThinkingLevel = validThinking.includes(body.thinkingLevel as ThinkingLevel)
    ? (body.thinkingLevel as ThinkingLevel)
    : modelId === 'OA_AI_V2'
      ? 'high'
      : 'low';

  const cfg = {
    id: modelId as ModelId,
    displayName: sanitizeStringInput(body.displayName, 60) || (modelId === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1'),
    provider,
    modelName: sanitizeStringInput(body.modelName, 100) || 'gemini-helium',
    fallbackProvider,
    thinkingLevel,
    systemPrompt: sanitizeStringInput(body.systemPrompt, 2500),
    enabled: body.enabled !== false,
    updatedAt: new Date().toISOString(),
  };
  db.modelConfigs[modelId] = cfg;
  appendAuditLog(admin.uid, 'update_model_config', 'model', modelId, `Provider set to ${provider} (${cfg.modelName})`);
  saveDb();
  res.json({ modelConfig: cfg });
});

app.put('/api/admin/plans/:planId', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const planId = String(req.params.planId);
  if (planId !== 'free' && planId !== 'premium') {
    res.status(400).json({ error: 'Invalid plan ID.' });
    return;
  }
  const db = getDb();
  const existing = db.plans[planId];
  const body = (req.body ?? {}) as Record<string, unknown>;
  const plan = {
    ...existing,
    id: planId as PlanId,
    monthlyPrice: Math.max(0, Math.min(10000, Number(body.monthlyPrice ?? existing.monthlyPrice) || 0)),
    dailyMessageLimit: Math.max(1, Math.min(100000, Math.round(Number(body.dailyMessageLimit ?? existing.dailyMessageLimit) || 30))),
    allowV2: Boolean(body.allowV2 ?? existing.allowV2),
    updatedAt: new Date().toISOString(),
  };
  db.plans[planId] = plan;
  appendAuditLog(admin.uid, 'update_plan', 'plan', planId, `Daily limit set to ${plan.dailyMessageLimit}`);
  saveDb();
  res.json({ plan });
});

app.post('/api/admin/plugins', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const cleanName = sanitizeStringInput(body.name, 60);
  if (!cleanName) {
    res.status(400).json({ error: 'Plugin name is required.' });
    return;
  }
  const id = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  if (!id) {
    res.status(400).json({ error: 'Invalid plugin name.' });
    return;
  }
  const db = getDb();
  const plugin = {
    id,
    name: cleanName,
    description: sanitizeStringInput(body.description, 240) || 'Admin-approved OA AI plugin.',
    category: sanitizeStringInput(body.category, 40) || 'Utilities',
    permissions: ['Inject task guidance into chat prompt'],
    systemPromptAddon: sanitizeStringInput(body.systemPromptAddon, 1000),
    enabledByDefault: false,
    isPremium: Boolean(body.isPremium),
    approved: true,
    version: '1.0.0',
    updatedAt: new Date().toISOString(),
  };
  db.plugins[id] = plugin;
  appendAuditLog(admin.uid, 'create_plugin', 'plugin', id, `Created plugin ${plugin.name}`);
  saveDb();
  res.status(201).json({ plugin });
});

app.delete('/api/admin/plugins/:pluginId', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const pluginId = String(req.params.pluginId);
  delete db.plugins[pluginId];
  appendAuditLog(admin.uid, 'delete_plugin', 'plugin', pluginId, 'Removed plugin from catalog');
  saveDb();
  res.json({ ok: true });
});

app.put('/api/admin/settings', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const body = (req.body ?? {}) as Record<string, unknown>;
  db.settings = {
    maintenanceMode: Boolean(body.maintenanceMode),
    announcementActive: Boolean(body.announcementActive),
    announcementText: sanitizeStringInput(body.announcementText, 240),
    allowSignups: body.allowSignups !== false,
    defaultPlan: body.defaultPlan === 'premium' ? 'premium' : 'free',
    updatedAt: new Date().toISOString(),
  };
  appendAuditLog(admin.uid, 'update_settings', 'system', 'global', 'Updated global settings');
  saveDb();
  res.json({ settings: db.settings });
});

// ---------- Model Studio Endpoints (Admin) ----------
app.get('/api/admin/studio', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const sortDesc = <T extends { updatedAt?: unknown }>(items: T[]) =>
    items.sort((a, b) => Date.parse(String(b.updatedAt || '')) - Date.parse(String(a.updatedAt || '')));
  res.json({
    versions: sortDesc(Object.values(db.modelVersions)),
    batches: sortDesc(Object.values(db.datasetBatches)),
    jobs: sortDesc(Object.values(db.trainingJobs)),
    knowledgeDocs: sortDesc(Object.values(db.knowledgeDocs)),
  });
});

app.post('/api/admin/versions', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const versionTag = sanitizeStringInput(body.versionTag, 60);
  const baseModel = sanitizeStringInput(body.baseModel, 120);
  if (!versionTag || !baseModel) {
    res.status(400).json({ error: 'Version tag and base model are required.' });
    return;
  }
  const db = getDb();
  const id = newId();
  const now = new Date().toISOString();
  const version = {
    id,
    versionTag,
    baseModel,
    adapterPath: sanitizeStringInput(body.adapterPath, 240),
    datasetExamplesCount: Math.max(0, Math.min(100_000_000, Math.round(Number(body.datasetExamplesCount) || 0))),
    status: 'ready' as const,
    notes: sanitizeStringInput(body.notes, 500),
    avgLatencyMs: 0,
    createdAt: now,
    updatedAt: now,
  };
  db.modelVersions[id] = version;
  appendAuditLog(admin.uid, 'create_model_version', 'modelVersion', id, `Registered ${versionTag}`);
  saveDb();
  res.status(201).json({ version });
});

app.post('/api/admin/versions/:id/activate', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const target = db.modelVersions[String(req.params.id)];
  if (!target) {
    res.status(404).json({ error: 'Model version not found.' });
    return;
  }
  const now = new Date().toISOString();
  for (const v of Object.values(db.modelVersions)) {
    if (v.id === target.id) {
      v.status = 'active';
      v.updatedAt = now;
    } else if (v.status === 'active') {
      v.status = 'archived';
      v.updatedAt = now;
    }
  }
  const currentV1 = db.modelConfigs['OA_AI_V1'];
  if (currentV1) {
    db.modelConfigs['OA_AI_V1'] = {
      ...currentV1,
      provider: 'oa_self_hosted',
      modelName: target.versionTag.slice(0, 100),
      updatedAt: now,
    };
  }
  appendAuditLog(admin.uid, 'activate_model_version', 'modelVersion', target.id, `Activated ${target.versionTag}`);
  saveDb();
  res.json({ version: target });
});

app.delete('/api/admin/versions/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const target = db.modelVersions[String(req.params.id)];
  if (target?.status === 'active') {
    res.status(400).json({ error: 'Activate another version before deleting the active one.' });
    return;
  }
  delete db.modelVersions[String(req.params.id)];
  saveDb();
  res.json({ ok: true });
});

app.post('/api/admin/batches', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = sanitizeStringInput(body.name, 120);
  if (!name) {
    res.status(400).json({ error: 'Batch name is required.' });
    return;
  }
  const db = getDb();
  const id = newId();
  const now = new Date().toISOString();
  const batch: DatasetBatchRecord = {
    id,
    name,
    monthTag: sanitizeStringInput(body.monthTag, 30) || now.slice(0, 7),
    totalRows: Math.max(0, Math.round(Number(body.totalRows) || 0)),
    validRows: Math.max(0, Math.round(Number(body.validRows) || 0)),
    duplicateRows: Math.max(0, Math.round(Number(body.duplicateRows) || 0)),
    rejectedRows: Math.max(0, Math.round(Number(body.rejectedRows) || 0)),
    categoriesSummary: sanitizeStringInput(body.categoriesSummary, 400),
    status: 'validated',
    notes: sanitizeStringInput(body.notes, 400),
    createdAt: now,
    updatedAt: now,
  };
  db.datasetBatches[id] = batch;
  appendAuditLog(admin.uid, 'save_dataset_batch', 'datasetBatch', id, `Logged ${name} (${batch.validRows} rows)`);
  saveDb();
  res.status(201).json({ batch });
});

app.patch('/api/admin/batches/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const batch = db.datasetBatches[String(req.params.id)];
  if (!batch) {
    res.status(404).json({ error: 'Batch not found.' });
    return;
  }
  const status = (req.body as { status?: unknown })?.status;
  if (status === 'validated' || status === 'queued_for_training' || status === 'trained') {
    batch.status = status;
    batch.updatedAt = new Date().toISOString();
    saveDb();
  }
  res.json({ batch });
});

app.delete('/api/admin/batches/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  delete db.datasetBatches[String(req.params.id)];
  saveDb();
  res.json({ ok: true });
});

app.post('/api/admin/jobs', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const versionTag = sanitizeStringInput(body.versionTag, 60);
  const baseModel = sanitizeStringInput(body.baseModel, 120);
  const batchName = sanitizeStringInput(body.batchName, 120);
  if (!versionTag || !baseModel || !batchName) {
    res.status(400).json({ error: 'Version tag, base model, and batch name are required.' });
    return;
  }
  const db = getDb();
  const id = newId();
  const now = new Date().toISOString();
  const job: TrainingJobRecord = {
    id,
    versionId: sanitizeStringInput(body.versionId, 128),
    versionTag,
    baseModel,
    batchName,
    method: body.method === 'qlora' ? 'qlora' : 'lora',
    epochs: Math.max(0.1, Math.min(50, Number(body.epochs) || 1)),
    learningRate: sanitizeStringInput(body.learningRate, 24) || '2e-4',
    checkpointPath: sanitizeStringInput(body.checkpointPath, 240),
    status: 'awaiting_gpu',
    notes: sanitizeStringInput(body.notes, 500),
    createdAt: now,
    updatedAt: now,
  };
  db.trainingJobs[id] = job;
  appendAuditLog(admin.uid, 'create_training_job', 'trainingJob', id, `Logged ${job.method.toUpperCase()} job for ${versionTag}`);
  saveDb();
  res.status(201).json({ job });
});

app.patch('/api/admin/jobs/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const job = db.trainingJobs[String(req.params.id)];
  if (!job) {
    res.status(404).json({ error: 'Training job not found.' });
    return;
  }
  const status = (req.body as { status?: unknown })?.status;
  if (
    status === 'awaiting_gpu' ||
    status === 'queued' ||
    status === 'running' ||
    status === 'completed' ||
    status === 'failed'
  ) {
    job.status = status;
    job.updatedAt = new Date().toISOString();
    saveDb();
  }
  res.json({ job });
});

app.delete('/api/admin/jobs/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  delete db.trainingJobs[String(req.params.id)];
  saveDb();
  res.json({ ok: true });
});

app.post('/api/admin/knowledge', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const title = sanitizeStringInput(body.title, 120);
  const content = sanitizeStringInput(body.content, 3000);
  if (!title || !content) {
    res.status(400).json({ error: 'Title and content are required.' });
    return;
  }
  const db = getDb();
  const id = newId();
  const tags = Array.isArray(body.tags)
    ? body.tags
        .map((t) => sanitizeStringInput(t, 32))
        .filter(Boolean)
        .slice(0, 12)
    : [];
  const docItem = {
    id,
    title,
    category: sanitizeStringInput(body.category, 40) || 'General',
    content,
    tags,
    enabled: body.enabled !== false,
    updatedAt: new Date().toISOString(),
  };
  db.knowledgeDocs[id] = docItem;
  appendAuditLog(admin.uid, 'create_knowledge_doc', 'knowledgeDoc', id, `Added "${title}"`);
  saveDb();
  res.status(201).json({ doc: docItem });
});

app.patch('/api/admin/knowledge/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  const docItem = db.knowledgeDocs[String(req.params.id)];
  if (!docItem) {
    res.status(404).json({ error: 'Knowledge document not found.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.title === 'string' && body.title.trim()) {
    docItem.title = sanitizeStringInput(body.title, 120);
  }
  if (typeof body.category === 'string' && body.category.trim()) {
    docItem.category = sanitizeStringInput(body.category, 40);
  }
  if (typeof body.content === 'string' && body.content.trim()) {
    docItem.content = sanitizeStringInput(body.content, 3000);
  }
  if (Array.isArray(body.tags)) {
    docItem.tags = body.tags
      .map((t) => sanitizeStringInput(t, 32))
      .filter(Boolean)
      .slice(0, 12);
  }
  if (typeof body.enabled === 'boolean') docItem.enabled = body.enabled;
  docItem.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ doc: docItem });
});

app.delete('/api/admin/knowledge/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const db = getDb();
  delete db.knowledgeDocs[String(req.params.id)];
  saveDb();
  res.json({ ok: true });
});

// ---------- Streaming AI Chat Endpoint (Zero Extra API Key Setup Needed) ----------
app.post('/api/chat/stream', chatLimiter, async (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();

  if (db.settings.maintenanceMode && user.role !== 'admin') {
    res.status(503).json({ error: 'OA AI is currently in maintenance mode. Please check back shortly.' });
    return;
  }

  resetDailyIfNeeded(user);
  const plan = db.plans[user.plan] ?? db.plans['free'];
  if (user.role !== 'admin' && plan && user.dailyMessagesUsed >= plan.dailyMessageLimit) {
    res.status(429).json({
      error: `Daily message limit reached (${plan.dailyMessageLimit}/${plan.dailyMessageLimit}). Wait for tomorrow's reset or upgrade your plan.`,
    });
    return;
  }

  const body = (req.body ?? {}) as {
    conversationId?: unknown;
    modelId?: unknown;
    provider?: unknown;
    fallbackProvider?: unknown;
    modelName?: unknown;
    thinkingLevel?: unknown;
    systemPrompt?: unknown;
    ragContext?: unknown;
    messages?: unknown;
    chatMode?: unknown;
    language?: unknown;
  };

  const chatMode: 'chat' | 'coding' = body.chatMode === 'coding' ? 'coding' : 'chat';
  const language: 'auto' | 'en' | 'hi' | 'hinglish' =
    body.language === 'en' || body.language === 'hi' || body.language === 'hinglish'
      ? body.language
      : 'auto';

  const modelId: ModelId = body.modelId === 'OA_AI_V2' ? 'OA_AI_V2' : 'OA_AI_V1';
  if (modelId === 'OA_AI_V2' && user.role !== 'admin' && plan && !plan.allowV2) {
    res.status(403).json({ error: 'OA AI V2 requires a Premium plan.' });
    return;
  }

  const modelCfg = db.modelConfigs[modelId];
  const validProviders: ProviderId[] = ['oa_self_hosted', 'gemini', 'openai', 'anthropic', 'custom'];
  const provider: ProviderId = validProviders.includes(body.provider as ProviderId)
    ? (body.provider as ProviderId)
    : modelCfg?.provider || 'gemini';
  const fallbackProvider: 'none' | ProviderId =
    body.fallbackProvider === 'none' || validProviders.includes(body.fallbackProvider as ProviderId)
      ? (body.fallbackProvider as 'none' | ProviderId)
      : modelCfg?.fallbackProvider || 'none';
  const validThinking: ThinkingLevel[] = ['minimal', 'low', 'medium', 'high'];
  const thinkingLevel: ThinkingLevel = validThinking.includes(body.thinkingLevel as ThinkingLevel)
    ? (body.thinkingLevel as ThinkingLevel)
    : modelCfg?.thinkingLevel || (modelId === 'OA_AI_V2' ? 'low' : 'minimal');
  const defaultModelForTier = modelId === 'OA_AI_V2' ? 'gemini-helium' : 'gemini-3.5-flash-lite';
  const modelName =
    sanitizeStringInput(body.modelName, 100) || modelCfg?.modelName || defaultModelForTier;

  const baseSystemPrompt = sanitizeStringInput(body.systemPrompt, 4000);
  const ragContext = sanitizeStringInput(body.ragContext, 4000);
  const systemPrompt = ragContext
    ? `${baseSystemPrompt}\n\nVerified Knowledge Base Context (use when relevant to answer accurately):\n${ragContext}`.trim()
    : baseSystemPrompt;

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'At least one message is required.' });
    return;
  }

  const messages: ChatTurnInput[] = [];
  for (const item of body.messages.slice(-24)) {
    if (
      item &&
      typeof item === 'object' &&
      ((item as { role?: unknown }).role === 'user' ||
        (item as { role?: unknown }).role === 'assistant')
    ) {
      const content = sanitizeStringInput((item as { content?: unknown }).content, 30000);
      if (content) {
        messages.push({ role: (item as { role: 'user' | 'assistant' }).role, content });
      }
    }
  }

  if (messages.length === 0) {
    res.status(400).json({ error: 'Messages cannot be empty.' });
    return;
  }

  const conversationId =
    typeof body.conversationId === 'string' ? sanitizeStringInput(body.conversationId, 128) : '';

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const userOverride = resolveUserAiOverride(user);
  const canPersist = Boolean(conversationId && db.conversations[conversationId]?.ownerId === user.uid);
  const streamMessageId = canPersist ? newId() : '';
  const startedAtMs = Date.now();
  sendEvent('meta', {
    modelId,
    messageId: streamMessageId,
    requestedProvider: userOverride?.provider ?? provider,
  });

  let accumulated = '';
  let lastCheckpointAt = Date.now();
  let lastCheckpointChars = 0;
  let usageCounted = false;
  let activeProvider: string = userOverride?.provider ?? provider;

  const checkpointPartial = (partial: boolean, latencyMs?: number) => {
    if (!canPersist || !streamMessageId || !accumulated.trim()) return { saved: false };
    const tokenEstimate = Math.max(1, Math.round(accumulated.length / 4));
    const resCheck = upsertAssistantMessageCheckpoint({
      messageId: streamMessageId,
      uid: user.uid,
      convId: conversationId,
      model: modelId,
      content: accumulated,
      provider: activeProvider,
      latencyMs: latencyMs ?? Math.max(1, Date.now() - startedAtMs),
      tokenEstimate,
      partial,
      countUsage: !usageCounted,
    });
    if (resCheck.saved && !usageCounted) usageCounted = true;
    lastCheckpointAt = Date.now();
    lastCheckpointChars = accumulated.length;
    return resCheck;
  };

  // Ensure partial output is persisted immediately if the client disconnects mid-generation
  abortController.signal.addEventListener('abort', () => {
    if (accumulated.trim()) {
      checkpointPartial(true);
    }
  });

  try {
    const result = await streamOAResponse({
      modelId,
      provider,
      fallbackProvider,
      modelName,
      thinkingLevel,
      systemPrompt,
      messages,
      userOverride,
      chatMode,
      language,
      signal: abortController.signal,
      onDelta: (text) => {
        accumulated += text;
        sendEvent('delta', { text });
        const now = Date.now();
        if (
          canPersist &&
          (now - lastCheckpointAt >= 2500 || accumulated.length - lastCheckpointChars >= 2000)
        ) {
          checkpointPartial(true);
        }
      },
    });

    activeProvider = result.provider;

    if (!accumulated.trim()) {
      sendEvent('error', {
        message: 'AI response came back empty. Please send your message again.',
      });
      return;
    }

    const tokenEstimate = Math.max(1, Math.round(result.totalChars / 4));
    let savedMessageId = streamMessageId;
    let saveWarning = '';
    if (canPersist && streamMessageId) {
      const saved = upsertAssistantMessageCheckpoint({
        messageId: streamMessageId,
        uid: user.uid,
        convId: conversationId,
        model: modelId,
        content: accumulated,
        provider: result.provider,
        latencyMs: result.latencyMs,
        tokenEstimate,
        partial: false,
        countUsage: !usageCounted,
      });
      if (saved.saved && !usageCounted) usageCounted = true;
      savedMessageId = saved.message.id;
      if (!saved.saved) {
        saveWarning = 'Response finished, but saving to history encountered a storage error.';
      }
    }

    sendEvent('done', {
      messageId: savedMessageId,
      provider: result.provider,
      modelUsed: result.modelUsed,
      latencyMs: result.latencyMs,
      firstTokenMs: result.firstTokenMs,
      tokenEstimate,
      dateKey: getTodayDateKey(),
      ...(saveWarning ? { saveWarning } : {}),
    });
  } catch (err) {
    if (abortController.signal.aborted) {
      return;
    }
    // Preserve any partial output already generated before the upstream error occurred
    let partialSaved = false;
    if (accumulated.trim() && canPersist) {
      const chk = checkpointPartial(true);
      partialSaved = chk.saved;
    }

    const rawMsg = err instanceof Error ? err.message : 'AI provider request failed.';
    let userMessage = 'Unable to complete the AI request right now. Please try again.';
    if (userOverride) {
      const label =
        userOverride.provider === 'openai'
          ? 'OpenAI'
          : userOverride.provider === 'anthropic'
            ? 'Anthropic'
            : 'Custom endpoint';
      if (/401|403|PERMISSION_DENIED|API_KEY_INVALID/.test(rawMsg)) {
        userMessage = `Your ${label} API key was rejected. Please verify the key configured on the server.`;
      } else if (/429|RESOURCE_EXHAUSTED/.test(rawMsg)) {
        userMessage = `Your ${label} account hit a rate or quota limit. Check your billing or try again shortly.`;
      } else if (/timeout|stalled|ETIMEDOUT/i.test(rawMsg)) {
        userMessage = `Your ${label} provider timed out while responding. Partial progress was saved if available.`;
      } else {
        userMessage = `Your ${label} provider failed to respond. Please try again shortly.`;
      }
    } else if (/PERMISSION_DENIED|API_KEY_INVALID|403|401/.test(rawMsg)) {
      userMessage = 'The AI service rejected the request. Please try again in a moment.';
    } else if (/RESOURCE_EXHAUSTED|429/.test(rawMsg)) {
      userMessage = 'Too many requests right now. Please wait a few seconds and try again.';
    } else if (/timeout|stalled|ETIMEDOUT/i.test(rawMsg)) {
      userMessage = 'The AI response timed out during generation. You can resume right from where it stopped.';
    } else if (/500|502|503|504/.test(rawMsg)) {
      userMessage = 'The AI server is temporarily busy. Please try again in a moment.';
    } else if (/network|fetch failed|ECONNRESET|ENOTFOUND/i.test(rawMsg)) {
      userMessage = 'Network connection to the AI service dropped. Partial text was preserved if available.';
    } else if (rawMsg.length > 0 && rawMsg.length <= 200 && !/<!doctype|<html/i.test(rawMsg)) {
      userMessage = rawMsg;
    }
    sendEvent('error', {
      message: userMessage,
      partial: Boolean(accumulated.trim()),
      savedMessageId: partialSaved ? streamMessageId : '',
    });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

export { app };

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const viteSpecifier = 'vite';
    const { createServer: createViteServer } = (await import(
      /* @vite-ignore */ viteSpecifier
    )) as typeof import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in preview environment */',
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;',
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;',
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`OA AI server listening on http://0.0.0.0:${port}`);
  });
}

if (!process.env['VERCEL']) {
  void startServer();
}
