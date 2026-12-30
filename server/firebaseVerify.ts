import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour fallback
const CLOCK_SKEW_SECONDS = 300; // 5 minutes
const CERT_FETCH_TIMEOUT_MS = 10_000;

export interface VerifiedFirebaseToken {
  uid: string;
  sub: string;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

const globalForCerts = globalThis as typeof globalThis & {
  __oaFirebaseCertCache?: CertCache;
};

function resolveConfigCandidates(): string[] {
  const candidates = [path.resolve('firebase-applet-config.json')];
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(dir, '..', 'firebase-applet-config.json'));
  } catch {
    // Ignore if import.meta.url cannot be resolved
  }
  return candidates;
}

function loadFirebaseProjectId(): string | null {
  for (const configPath of resolveConfigCandidates()) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
      if (
        typeof raw.projectId === 'string' &&
        raw.projectId.trim() &&
        raw.projectId !== 'remixed-project-id'
      ) {
        return raw.projectId.trim();
      }
    } catch {
      // Try next candidate
    }
  }

  const fromEnv = process.env['FIREBASE_PROJECT_ID']?.trim();
  if (fromEnv && fromEnv !== 'remixed-project-id') {
    return fromEnv;
  }
  return null;
}

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return DEFAULT_CACHE_TTL_MS;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return DEFAULT_CACHE_TTL_MS;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_CACHE_TTL_MS;
  return Math.min(seconds * 1000, 24 * 60 * 60 * 1000);
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  const cached = globalForCerts.__oaFirebaseCertCache;
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.certs;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CERT_FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      throw new Error(`Failed to fetch Firebase public certificates (HTTP ${resp.status}).`);
    }
    const json = (await resp.json()) as Record<string, unknown>;
    const certs: Record<string, string> = {};
    for (const [kid, pem] of Object.entries(json)) {
      if (typeof pem === 'string' && pem.includes('BEGIN CERTIFICATE')) {
        certs[kid] = pem;
      }
    }
    if (Object.keys(certs).length === 0) {
      throw new Error('Firebase public certificate response was empty.');
    }
    globalForCerts.__oaFirebaseCertCache = {
      certs,
      expiresAt: now + parseMaxAgeMs(resp.headers.get('cache-control')),
    };
    return certs;
  } finally {
    clearTimeout(timeout);
  }
}

function decodeBase64UrlJson<T>(segment: string, label: string): T {
  try {
    const text = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Invalid Firebase ID token ${label}.`);
    }
    return parsed as T;
  } catch {
    throw new Error(`Malformed Firebase ID token ${label}.`);
  }
}

export function verifyFirebaseTokenWithCerts(
  idToken: string,
  expectedProjectId: string,
  certs: Record<string, string>,
  nowSec = Math.floor(Date.now() / 1000),
): VerifiedFirebaseToken {
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('Invalid Firebase ID token format.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(headerB64, 'header');
  if (header.alg !== 'RS256') {
    throw new Error('Invalid Firebase ID token algorithm.');
  }
  if (typeof header.kid !== 'string' || !header.kid.trim()) {
    throw new Error('Missing Firebase ID token key identifier.');
  }

  const certPem = certs[header.kid];
  if (!certPem) {
    const err = new Error('Unknown Firebase ID token signing key.');
    (err as Error & { code?: string }).code = 'KID_NOT_FOUND';
    throw err;
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`, 'utf8');
  verifier.end();
  const signatureBuf = Buffer.from(signatureB64, 'base64url');
  if (!verifier.verify(certPem, signatureBuf)) {
    throw new Error('Firebase ID token signature verification failed.');
  }

  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64, 'payload');
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;

  if (payload['aud'] !== expectedProjectId) {
    throw new Error('Firebase ID token audience mismatch.');
  }
  if (payload['iss'] !== expectedIssuer) {
    throw new Error('Firebase ID token issuer mismatch.');
  }
  const sub = payload['sub'];
  if (typeof sub !== 'string' || !sub.trim() || sub.length > 128) {
    throw new Error('Firebase ID token subject is invalid.');
  }

  const exp = payload['exp'];
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= nowSec) {
    throw new Error('Firebase ID token has expired.');
  }

  const iat = payload['iat'];
  if (typeof iat !== 'number' || !Number.isFinite(iat) || iat > nowSec + CLOCK_SKEW_SECONDS) {
    throw new Error('Firebase ID token issued-at time is invalid.');
  }

  const authTime = payload['auth_time'];
  if (authTime !== undefined) {
    if (
      typeof authTime !== 'number' ||
      !Number.isFinite(authTime) ||
      authTime > nowSec + CLOCK_SKEW_SECONDS
    ) {
      throw new Error('Firebase ID token auth_time is invalid.');
    }
  }

  return {
    uid: sub,
    sub,
    aud: expectedProjectId,
    iss: expectedIssuer,
    exp,
    iat,
    ...(typeof authTime === 'number' ? { auth_time: authTime } : {}),
    ...(typeof payload['email'] === 'string' ? { email: payload['email'] } : {}),
    ...(typeof payload['email_verified'] === 'boolean'
      ? { email_verified: payload['email_verified'] }
      : {}),
    ...(typeof payload['name'] === 'string' ? { name: payload['name'] } : {}),
    ...(typeof payload['picture'] === 'string' ? { picture: payload['picture'] } : {}),
  };
}

export function isFirebaseAuthConfigured(): boolean {
  return Boolean(loadFirebaseProjectId());
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  const projectId = loadFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project configuration is missing.');
  }

  const certs = await fetchGooglePublicCerts(false);
  try {
    return verifyFirebaseTokenWithCerts(idToken, projectId, certs);
  } catch (err) {
    // Retry once with refreshed Google public certs in case keys rotated
    if ((err as { code?: string })?.code === 'KID_NOT_FOUND') {
      const freshCerts = await fetchGooglePublicCerts(true);
      return verifyFirebaseTokenWithCerts(idToken, projectId, freshCerts);
    }
    throw err;
  }
}
