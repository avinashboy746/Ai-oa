// OA AI – Ultimate Edition
// Production Cloudflare Workers API backed by Cloudflare D1 (SQLite + FTS5) and Cloudflare R2 (media).

import {
  decryptSecret,
  encryptSecret,
  hashPasswordPBKDF2,
  maskApiKey,
  newId,
  randomTokenHex,
  sha256Hex,
  verifyPasswordPBKDF2,
} from './crypto';
import { defaultWorkersEngine, type EngineKnowledgeDoc, type EngineTurn } from './localEngine';

export interface Env {
  DB: D1Database;
  MEDIA_BUCKET: R2Bucket;
  OA_ENCRYPTION_KEY: string;
  ALLOWED_ORIGINS?: string;
  COOKIE_SAMESITE?: 'Lax' | 'None' | 'Strict';
  ALLOW_SIGNUPS?: string;
  MAINTENANCE_MODE?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
}

interface UserRow {
  uid: string;
  username: string;
  email: string;
  display_name: string;
  initials: string;
  bio: string;
  avatar_url: string;
  password_hash: string;
  role: 'user' | 'admin';
  plan: 'free' | 'premium';
  status: 'active' | 'banned';
  theme: 'dark' | 'light';
  daily_messages_used: number;
  daily_date_key: string;
  total_messages: number;
  created_at: string;
  updated_at: string;
}

const SESSION_COOKIE = 'oa_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30;
const RESET_TTL_MS = 30 * 60 * 1000;

const ALLOWED_MEDIA: Record<string, { kind: 'image' | 'video' | 'document'; maxBytes: number }> = {
  'image/png': { kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'image/jpeg': { kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'image/webp': { kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'image/gif': { kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'video/mp4': { kind: 'video', maxBytes: 50 * 1024 * 1024 },
  'video/webm': { kind: 'video', maxBytes: 50 * 1024 * 1024 },
  'application/pdf': { kind: 'document', maxBytes: 20 * 1024 * 1024 },
  'text/plain': { kind: 'document', maxBytes: 5 * 1024 * 1024 },
  'text/markdown': { kind: 'document', maxBytes: 5 * 1024 * 1024 },
  'application/json': { kind: 'document', maxBytes: 5 * 1024 * 1024 },
};

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

function sanitizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 32);
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\0/g, '').trim().slice(0, maxLen);
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '169.254.169.254' ||
      host === '::1' ||
      host.startsWith('[')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function toPublicUser(u: UserRow) {
  return {
    uid: u.uid,
    username: u.username,
    email: u.email,
    displayName: u.display_name,
    initials: u.initials,
    bio: u.bio,
    avatarUrl: u.avatar_url,
    role: u.role,
    plan: u.plan,
    status: u.status,
    theme: u.theme,
    dailyMessagesUsed: u.daily_messages_used,
    dailyDateKey: u.daily_date_key,
    totalMessages: u.total_messages,
    createdAt: u.created_at,
    updatedAt: u.updated_at,
  };
}

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function buildCorsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowOrigin = origin && allowed.includes(origin) ? origin : '';
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    Vary: 'Origin',
  };
  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Access-Control-Allow-Methods'] = 'GET,POST,PUT,PATCH,DELETE,OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type,Authorization,X-Requested-With';
  }
  return headers;
}

function sessionCookieHeader(req: Request, env: Env, token: string): string {
  const isHttps = new URL(req.url).protocol === 'https:';
  const sameSite = env.COOKIE_SAMESITE || (isHttps ? 'Lax' : 'Lax');
  const secure = isHttps || sameSite === 'None' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_MAX_AGE_SEC}; HttpOnly${secure}; SameSite=${sameSite}`;
}

function clearCookieHeader(req: Request, env: Env): string {
  const isHttps = new URL(req.url).protocol === 'https:';
  const sameSite = env.COOKIE_SAMESITE || (isHttps ? 'Lax' : 'Lax');
  const secure = isHttps || sameSite === 'None' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly${secure}; SameSite=${sameSite}`;
}

function json(
  data: unknown,
  status: number,
  cors: Record<string, string>,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...cors,
      ...(extraHeaders || {}),
    },
  });
}

async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 256_000): Promise<T | null> {
  const contentLength = Number(req.headers.get('Content-Length') || 0);
  if (contentLength > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function checkRateLimit(
  env: Env,
  req: Request,
  scope: string,
  limit: number,
  windowSec: number,
): Promise<boolean> {
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  const bucketKey = `${scope}:${ip}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE bucket_key = ?')
    .bind(bucketKey)
    .first<{ count: number; reset_at: number }>();

  if (!existing || existing.reset_at <= nowSec) {
    await env.DB.prepare(
      'INSERT OR REPLACE INTO rate_limits (bucket_key, count, reset_at) VALUES (?, ?, ?)',
    )
      .bind(bucketKey, 1, nowSec + windowSec)
      .run();
    return true;
  }
  if (existing.count >= limit) return false;
  await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?')
    .bind(bucketKey)
    .run();
  return true;
}

async function createSession(env: Env, req: Request, uid: string): Promise<string> {
  const rawToken = randomTokenHex(32);
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_MAX_AGE_SEC * 1000);
  const ua = cleanText(req.headers.get('User-Agent'), 200);
  const ipPrefix = (req.headers.get('CF-Connecting-IP') || '').split('.').slice(0, 3).join('.');

  await env.DB.prepare(
    `INSERT INTO sessions (id, uid, token_hash, user_agent, ip_prefix, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(newId(), uid, tokenHash, ua, ipPrefix, now.toISOString(), expires.toISOString())
    .run();

  return rawToken;
}

async function getAuthUser(req: Request, env: Env): Promise<UserRow | null> {
  const cookies = parseCookies(req.headers.get('Cookie'));
  const token = cookies[SESSION_COOKIE];
  if (!token || token.length < 32) return null;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s
     INNER JOIN users u ON u.uid = s.uid
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status = 'active'
     LIMIT 1`,
  )
    .bind(tokenHash, nowIso)
    .first<UserRow>();

  return row ?? null;
}

async function audit(
  env: Env,
  actorUid: string | null,
  action: string,
  targetType: string,
  targetId: string,
  detail: string,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO security_logs (id, actor_uid, action, target_type, target_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(newId(), actorUid, action, targetType, targetId, detail.slice(0, 400), new Date().toISOString())
    .run();
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

async function callExternalOpenAICompatible(args: {
  endpoint: string;
  apiKey: string;
  model: string;
  messages: EngineTurn[];
  systemPrompt: string;
}): Promise<string> {
  const payload = {
    model: args.model,
    messages: [
      ...(args.systemPrompt ? [{ role: 'system', content: args.systemPrompt }] : []),
      ...args.messages.slice(-16),
    ],
    temperature: 0.7,
    max_tokens: 1024,
  };
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (args.apiKey) headers['Authorization'] = `Bearer ${args.apiKey}`;
  const res = await fetch(args.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() || '';
}

async function callAnthropic(args: {
  apiKey: string;
  model: string;
  messages: EngineTurn[];
  systemPrompt: string;
}): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': args.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: args.model || 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      system: args.systemPrompt || undefined,
      messages: args.messages.slice(-16).map((m) => ({ role: m.role, content: m.content })),
    }),
  });
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
  const data = (await res.json()) as { content?: Array<{ text?: string }> };
  return data.content?.[0]?.text?.trim() || '';
}

function sseResponse(events: Array<{ event: string; data: unknown }>, cors: Record<string, string>): Response {
  const body = events
    .map((e) => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`)
    .join('');
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      ...cors,
    },
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = buildCorsHeaders(req, env);
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method.toUpperCase();

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    // CSRF protection for cookie-authenticated mutations
    if (
      path.startsWith('/api/') &&
      method !== 'GET' &&
      method !== 'HEAD' &&
      parseCookies(req.headers.get('Cookie'))[SESSION_COOKIE]
    ) {
      const xrw = req.headers.get('X-Requested-With');
      const origin = req.headers.get('Origin') || '';
      const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
      const sameOrigin = origin === url.origin;
      if (xrw !== 'oa-ai' && origin && !sameOrigin && !allowed.includes(origin)) {
        return json({ error: 'Cross-site request blocked.' }, 403, cors);
      }
    }

    // Health
    if (method === 'GET' && path === '/api/health') {
      return json({ ok: true, service: 'oa-ai-cloudflare-worker' }, 200, cors);
    }

    // ---------- Auth Routes ----------
    if (method === 'POST' && path === '/api/auth/register') {
      if (!(await checkRateLimit(env, req, 'auth_reg', 15, 60))) {
        return json({ error: 'Too many attempts. Please wait a minute.' }, 429, cors);
      }
      if (env.ALLOW_SIGNUPS === 'false') {
        return json({ error: 'Registrations are currently paused.' }, 403, cors);
      }
      const body = await readJson<{ username?: unknown; email?: unknown; password?: unknown }>(req, 16_000);
      if (!body) return json({ error: 'Invalid request body.' }, 400, cors);
      const username = sanitizeUsername(String(body.username || ''));
      const email = cleanText(body.email, 254).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';

      if (username.length < 3) {
        return json({ error: 'Username must be at least 3 characters (letters, numbers, . _ -).' }, 400, cors);
      }
      if (!isValidEmail(email)) {
        return json({ error: 'Please enter a valid email address.' }, 400, cors);
      }
      if (password.length < 8) {
        return json({ error: 'Password must be at least 8 characters long.' }, 400, cors);
      }

      const uid = newId();
      const now = new Date().toISOString();
      const passwordHash = await hashPasswordPBKDF2(password);
      const initials = makeInitials(username);

      try {
        await env.DB.prepare(
          `INSERT INTO users (uid, username, email, display_name, initials, password_hash, role, plan, status, daily_date_key, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'user', 'free', 'active', ?, ?, ?)`,
        )
          .bind(uid, username, email, username, initials, passwordHash, getTodayKey(), now, now)
          .run();
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('UNIQUE')) {
          return json({ error: 'An account with that email or username already exists.' }, 409, cors);
        }
        return json({ error: 'Unable to create account right now.' }, 500, cors);
      }

      const token = await createSession(env, req, uid);
      const created = await env.DB.prepare('SELECT * FROM users WHERE uid = ?').bind(uid).first<UserRow>();
      await audit(env, uid, 'register', 'user', uid, `New account ${username}`);
      return json(
        { user: created ? toPublicUser(created) : null },
        201,
        cors,
        { 'Set-Cookie': sessionCookieHeader(req, env, token) },
      );
    }

    if (method === 'POST' && path === '/api/auth/login') {
      if (!(await checkRateLimit(env, req, 'auth_login', 20, 60))) {
        return json({ error: 'Too many login attempts. Please wait a minute.' }, 429, cors);
      }
      const body = await readJson<{ identifier?: unknown; email?: unknown; password?: unknown }>(req, 16_000);
      if (!body) return json({ error: 'Invalid request body.' }, 400, cors);
      const identifier = cleanText(body.identifier ?? body.email, 254).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      if (!identifier || !password) {
        return json({ error: 'Email/username and password are required.' }, 400, cors);
      }

      const user = await env.DB.prepare(
        'SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ? LIMIT 1',
      )
        .bind(identifier, identifier)
        .first<UserRow>();

      if (!user || !(await verifyPasswordPBKDF2(password, user.password_hash))) {
        return json({ error: 'Invalid email/username or password.' }, 401, cors);
      }
      if (user.status !== 'active') {
        return json({ error: 'This account has been suspended.' }, 403, cors);
      }

      const token = await createSession(env, req, user.uid);
      return json(
        { user: toPublicUser(user) },
        200,
        cors,
        { 'Set-Cookie': sessionCookieHeader(req, env, token) },
      );
    }

    if (method === 'POST' && path === '/api/auth/logout') {
      const cookies = parseCookies(req.headers.get('Cookie'));
      const raw = cookies[SESSION_COOKIE];
      if (raw) {
        const hash = await sha256Hex(raw);
        await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?')
          .bind(new Date().toISOString(), hash)
          .run();
      }
      return json({ ok: true }, 200, cors, { 'Set-Cookie': clearCookieHeader(req, env) });
    }

    if (method === 'GET' && (path === '/api/auth/session' || path === '/api/auth/me')) {
      const user = await getAuthUser(req, env);
      if (!user) return json({ authenticated: false, user: null }, 401, cors);
      return json({ authenticated: true, user: toPublicUser(user) }, 200, cors);
    }

    if (method === 'POST' && path === '/api/auth/forgot-password') {
      if (!(await checkRateLimit(env, req, 'auth_forgot', 5, 300))) {
        return json({ error: 'Too many reset requests. Please try again later.' }, 429, cors);
      }
      const body = await readJson<{ email?: unknown }>(req, 8_000);
      const email = cleanText(body?.email, 254).toLowerCase();
      if (!isValidEmail(email)) {
        return json({ error: 'Please enter a valid email address.' }, 400, cors);
      }

      const user = await env.DB.prepare('SELECT uid, email FROM users WHERE lower(email) = ? LIMIT 1')
        .bind(email)
        .first<{ uid: string; email: string }>();

      if (user) {
        const rawToken = randomTokenHex(24);
        const tokenHash = await sha256Hex(rawToken);
        const now = new Date();
        const expires = new Date(now.getTime() + RESET_TTL_MS);
        await env.DB.prepare(
          'INSERT INTO password_resets (id, uid, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
        )
          .bind(newId(), user.uid, tokenHash, expires.toISOString(), now.toISOString())
          .run();

        if (env.RESEND_API_KEY && env.EMAIL_FROM) {
          await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${env.RESEND_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: env.EMAIL_FROM,
              to: user.email,
              subject: 'OA AI Password Reset Token',
              text: `Use this single-use reset token within 30 minutes:\n\n${rawToken}`,
            }),
          });
        } else {
          console.log(`[OA AI Password Reset] uid=${user.uid} token=${rawToken}`);
        }
        await audit(env, user.uid, 'password_reset_requested', 'user', user.uid, 'Token generated');
      }

      return json(
        { ok: true, message: 'If an account matches that email, a single-use reset token has been sent.' },
        200,
        cors,
      );
    }

    if (method === 'POST' && path === '/api/auth/reset-password') {
      const body = await readJson<{ token?: unknown; newPassword?: unknown }>(req, 8_000);
      const rawToken = cleanText(body?.token, 128);
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
      if (!rawToken || newPassword.length < 8) {
        return json({ error: 'Valid reset token and password (min 8 chars) are required.' }, 400, cors);
      }

      const tokenHash = await sha256Hex(rawToken);
      const nowIso = new Date().toISOString();
      const reset = await env.DB.prepare(
        'SELECT id, uid FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? LIMIT 1',
      )
        .bind(tokenHash, nowIso)
        .first<{ id: string; uid: string }>();

      if (!reset) {
        return json({ error: 'Invalid or expired reset token.' }, 400, cors);
      }

      const newHash = await hashPasswordPBKDF2(newPassword);
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE uid = ?').bind(
          newHash,
          nowIso,
          reset.uid,
        ),
        env.DB.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').bind(nowIso, reset.id),
        env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE uid = ? AND revoked_at IS NULL').bind(
          nowIso,
          reset.uid,
        ),
      ]);
      await audit(env, reset.uid, 'password_reset_completed', 'user', reset.uid, 'All sessions revoked');
      return json(
        { ok: true, message: 'Password updated. Please sign in.' },
        200,
        cors,
        { 'Set-Cookie': clearCookieHeader(req, env) },
      );
    }

    // ---------- Authenticated Routes Below ----------
    const user = await getAuthUser(req, env);
    if (!user) return json({ error: 'Please sign in to continue.' }, 401, cors);

    // Optional external AI provider config (AES-256-GCM encrypted in D1)
    if (method === 'GET' && path === '/api/auth/ai-config') {
      const cfg = await env.DB.prepare('SELECT * FROM user_ai_configs WHERE owner_id = ?')
        .bind(user.uid)
        .first<Record<string, unknown>>();
      return json(
        {
          config: {
            activeProvider: cfg?.active_provider || 'default',
            openai: {
              enabled: Boolean(cfg?.openai_enabled),
              model: cfg?.openai_model || 'gpt-4o-mini',
              hasKey: Boolean(cfg?.openai_key_enc),
              keyHint: cfg?.openai_key_hint || '',
            },
            anthropic: {
              enabled: Boolean(cfg?.anthropic_enabled),
              model: cfg?.anthropic_model || 'claude-sonnet-4-20250514',
              hasKey: Boolean(cfg?.anthropic_key_enc),
              keyHint: cfg?.anthropic_key_hint || '',
            },
            custom: {
              enabled: Boolean(cfg?.custom_enabled),
              model: cfg?.custom_model || '',
              endpoint: cfg?.custom_endpoint || '',
              hasKey: Boolean(cfg?.custom_key_enc),
              keyHint: cfg?.custom_key_hint || '',
            },
          },
        },
        200,
        cors,
      );
    }

    if (method === 'PUT' && path === '/api/auth/ai-config') {
      if (!env.OA_ENCRYPTION_KEY) {
        return json({ error: 'Server encryption key is not configured.' }, 500, cors);
      }
      const body = await readJson<Record<string, unknown>>(req, 32_000);
      if (!body) return json({ error: 'Invalid request body.' }, 400, cors);

      const cur = await env.DB.prepare('SELECT * FROM user_ai_configs WHERE owner_id = ?')
        .bind(user.uid)
        .first<Record<string, unknown>>();

      const openai = (body.openai || {}) as Record<string, unknown>;
      const anthropic = (body.anthropic || {}) as Record<string, unknown>;
      const custom = (body.custom || {}) as Record<string, unknown>;

      const customEndpoint = cleanText(custom.endpoint ?? cur?.custom_endpoint, 300);
      if (customEndpoint && !isSafeExternalUrl(customEndpoint)) {
        return json({ error: 'Custom endpoint must be a public HTTP(S) URL.' }, 400, cors);
      }

      const updateKey = async (input: Record<string, unknown>, prevEnc: unknown, prevHint: unknown) => {
        if (input.clearKey === true) return { enc: null, hint: null };
        const raw = typeof input.apiKey === 'string' ? input.apiKey.trim().slice(0, 512) : '';
        if (raw) {
          return {
            enc: await encryptSecret(raw, env.OA_ENCRYPTION_KEY),
            hint: maskApiKey(raw),
          };
        }
        return {
          enc: typeof prevEnc === 'string' ? prevEnc : null,
          hint: typeof prevHint === 'string' ? prevHint : null,
        };
      };

      const oKey = await updateKey(openai, cur?.openai_key_enc, cur?.openai_key_hint);
      const aKey = await updateKey(anthropic, cur?.anthropic_key_enc, cur?.anthropic_key_hint);
      const cKey = await updateKey(custom, cur?.custom_key_enc, cur?.custom_key_hint);

      const active = ['default', 'openai', 'anthropic', 'custom'].includes(String(body.activeProvider))
        ? String(body.activeProvider)
        : String(cur?.active_provider || 'default');

      await env.DB.prepare(
        `INSERT OR REPLACE INTO user_ai_configs (
          owner_id, active_provider,
          openai_enabled, openai_model, openai_key_enc, openai_key_hint,
          anthropic_enabled, anthropic_model, anthropic_key_enc, anthropic_key_hint,
          custom_enabled, custom_model, custom_endpoint, custom_key_enc, custom_key_hint,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          user.uid,
          active,
          openai.enabled ?? cur?.openai_enabled ? 1 : 0,
          cleanText(openai.model ?? cur?.openai_model, 100) || 'gpt-4o-mini',
          oKey.enc,
          oKey.hint,
          anthropic.enabled ?? cur?.anthropic_enabled ? 1 : 0,
          cleanText(anthropic.model ?? cur?.anthropic_model, 100) || 'claude-sonnet-4-20250514',
          aKey.enc,
          aKey.hint,
          custom.enabled ?? cur?.custom_enabled ? 1 : 0,
          cleanText(custom.model ?? cur?.custom_model, 120),
          customEndpoint,
          cKey.enc,
          cKey.hint,
          new Date().toISOString(),
        )
        .run();

      return json({ ok: true }, 200, cors);
    }

    // Conversations CRUD (strictly private per owner_id)
    if (method === 'GET' && path === '/api/conversations') {
      const rows = await env.DB.prepare(
        `SELECT id, owner_id as ownerId, title, model, tool_id as toolId,
                message_count as messageCount, last_message_preview as lastMessagePreview,
                pinned, created_at as createdAt, updated_at as updatedAt
         FROM conversations
         WHERE owner_id = ?
         ORDER BY pinned DESC, updated_at DESC
         LIMIT 100`,
      )
        .bind(user.uid)
        .all();
      return json({ conversations: rows.results }, 200, cors);
    }

    if (method === 'POST' && path === '/api/conversations') {
      const body = await readJson<{ title?: unknown; model?: unknown; toolId?: unknown }>(req, 16_000);
      const id = newId();
      const now = new Date().toISOString();
      const title = cleanText(body?.title, 120) || 'New Conversation';
      const model = body?.model === 'OA_AI_V2' ? 'OA_AI_V2' : 'OA_AI_V1';
      const toolId = cleanText(body?.toolId, 64);

      await env.DB.prepare(
        `INSERT INTO conversations (id, owner_id, title, model, tool_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(id, user.uid, title, model, toolId, now, now)
        .run();

      return json(
        {
          conversation: {
            id,
            ownerId: user.uid,
            title,
            model,
            toolId,
            messageCount: 0,
            lastMessagePreview: '',
            pinned: 0,
            createdAt: now,
            updatedAt: now,
          },
        },
        201,
        cors,
      );
    }

    const convMatch = path.match(/^\/api\/conversations\/([^/]+)$/);
    if (convMatch) {
      const convId = convMatch[1];
      if (method === 'PATCH') {
        const body = await readJson<{ title?: unknown; pinned?: unknown; model?: unknown }>(req, 8_000);
        const existing = await env.DB.prepare(
          'SELECT id, owner_id FROM conversations WHERE id = ? AND owner_id = ?',
        )
          .bind(convId, user.uid)
          .first();
        if (!existing) return json({ error: 'Conversation not found.' }, 404, cors);

        const now = new Date().toISOString();
        if (typeof body?.title === 'string' && body.title.trim()) {
          await env.DB.prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
            .bind(cleanText(body.title, 120), now, convId, user.uid)
            .run();
        }
        if (typeof body?.pinned === 'boolean') {
          await env.DB.prepare('UPDATE conversations SET pinned = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
            .bind(body.pinned ? 1 : 0, now, convId, user.uid)
            .run();
        }
        return json({ ok: true }, 200, cors);
      }
      if (method === 'DELETE') {
        await env.DB.prepare('DELETE FROM conversations WHERE id = ? AND owner_id = ?')
          .bind(convId, user.uid)
          .run();
        return json({ ok: true }, 200, cors);
      }
    }

    // Cursor-paginated messages (scales efficiently to 10M+ rows)
    const msgListMatch = path.match(/^\/api\/conversations\/([^/]+)\/messages$/);
    if (msgListMatch) {
      const convId = msgListMatch[1];
      const conv = await env.DB.prepare('SELECT id FROM conversations WHERE id = ? AND owner_id = ?')
        .bind(convId, user.uid)
        .first();
      if (!conv) return json({ error: 'Conversation not found.' }, 404, cors);

      if (method === 'GET') {
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
        const beforeSeq = Number(url.searchParams.get('beforeSeq') || 0);
        const res = beforeSeq > 0
          ? await env.DB.prepare(
              `SELECT seq, id, owner_id as ownerId, conversation_id as conversationId,
                      role, content, model, provider, latency_ms as latencyMs,
                      token_estimate as tokenEstimate, created_at as createdAt, updated_at as updatedAt
               FROM messages
               WHERE conversation_id = ? AND owner_id = ? AND seq < ?
               ORDER BY seq DESC
               LIMIT ?`,
            )
              .bind(convId, user.uid, beforeSeq, limit)
              .all()
          : await env.DB.prepare(
              `SELECT seq, id, owner_id as ownerId, conversation_id as conversationId,
                      role, content, model, provider, latency_ms as latencyMs,
                      token_estimate as tokenEstimate, created_at as createdAt, updated_at as updatedAt
               FROM messages
               WHERE conversation_id = ? AND owner_id = ?
               ORDER BY seq DESC
               LIMIT ?`,
            )
              .bind(convId, user.uid, limit)
              .all();

        const rows = (res.results as Array<{ seq: number }>).reverse();
        return json(
          {
            messages: rows,
            nextCursor: rows.length === limit ? rows[0]?.seq ?? null : null,
          },
          200,
          cors,
        );
      }

      if (method === 'POST') {
        const body = await readJson<{ content?: unknown; model?: unknown }>(req, 128_000);
        const content = cleanText(body?.content, 60_000);
        if (!content) return json({ error: 'Message content cannot be empty.' }, 400, cors);
        const id = newId();
        const now = new Date().toISOString();
        const model = body?.model === 'OA_AI_V2' ? 'OA_AI_V2' : 'OA_AI_V1';

        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO messages (id, owner_id, conversation_id, role, content, model, provider, created_at, updated_at)
             VALUES (?, ?, ?, 'user', ?, ?, 'user', ?, ?)`,
          ).bind(id, user.uid, convId, content, model, now, now),
          env.DB.prepare(
            `UPDATE conversations
             SET message_count = message_count + 1, last_message_preview = ?, updated_at = ?
             WHERE id = ? AND owner_id = ?`,
          ).bind(content.slice(0, 120), now, convId, user.uid),
        ]);
        return json({ message: { id, conversationId: convId, role: 'user', content, model, createdAt: now } }, 201, cors);
      }
    }

    // FTS5 private message search
    if (method === 'GET' && path === '/api/messages/search') {
      const q = cleanText(url.searchParams.get('q'), 100).replace(/["'*()]/g, ' ').trim();
      if (q.length < 2) return json({ results: [] }, 200, cors);
      const rows = await env.DB.prepare(
        `SELECT m.id, m.conversation_id as conversationId, c.title as conversationTitle,
                m.role, substr(m.content, 1, 220) as snippet, m.created_at as createdAt
         FROM messages_fts fts
         INNER JOIN messages m ON m.seq = fts.rowid
         INNER JOIN conversations c ON c.id = m.conversation_id
         WHERE messages_fts MATCH ? AND m.owner_id = ?
         ORDER BY m.seq DESC
         LIMIT 40`,
      )
        .bind(q, user.uid)
        .all();
      return json({ results: rows.results }, 200, cors);
    }

    // Chat SSE endpoint (optional encrypted provider -> fallback independent local engine)
    if (method === 'POST' && path === '/api/chat/stream') {
      if (!(await checkRateLimit(env, req, `chat:${user.uid}`, 40, 60))) {
        return json({ error: 'Rate limit reached. Please wait a moment.' }, 429, cors);
      }
      if (env.MAINTENANCE_MODE === 'true' && user.role !== 'admin') {
        return json({ error: 'OA AI is in maintenance mode.' }, 503, cors);
      }
      const body = await readJson<{
        conversationId?: unknown;
        modelId?: unknown;
        systemPrompt?: unknown;
        messages?: unknown;
      }>(req, 128_000);
      if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
        return json({ error: 'At least one message is required.' }, 400, cors);
      }

      const history: EngineTurn[] = [];
      for (const item of body.messages.slice(-20)) {
        if (item && typeof item === 'object') {
          const role = (item as { role?: unknown }).role;
          const content = cleanText((item as { content?: unknown }).content, 30_000);
          if ((role === 'user' || role === 'assistant') && content) {
            history.push({ role, content });
          }
        }
      }
      const lastUser = [...history].reverse().find((m) => m.role === 'user')?.content || '';
      if (!lastUser) return json({ error: 'Message content cannot be empty.' }, 400, cors);

      const startedAt = Date.now();
      const modelId = body.modelId === 'OA_AI_V2' ? 'OA_AI_V2' : 'OA_AI_V1';
      const systemPrompt = cleanText(body.systemPrompt, 2000);
      let replyText = '';
      let providerUsed = 'oa_local_engine';
      let modelUsed = 'oa_local_engine';

      // Check optional per-user external provider config
      const cfg = await env.DB.prepare('SELECT * FROM user_ai_configs WHERE owner_id = ?')
        .bind(user.uid)
        .first<Record<string, unknown>>();
      const activeProvider = String(cfg?.active_provider || 'default');

      try {
        if (activeProvider === 'openai' && cfg?.openai_enabled && cfg?.openai_key_enc) {
          const key = await decryptSecret(String(cfg.openai_key_enc), env.OA_ENCRYPTION_KEY);
          if (key) {
            replyText = await callExternalOpenAICompatible({
              endpoint: 'https://api.openai.com/v1/chat/completions',
              apiKey: key,
              model: String(cfg.openai_model || 'gpt-4o-mini'),
              messages: history,
              systemPrompt,
            });
            providerUsed = 'openai';
            modelUsed = String(cfg.openai_model || 'gpt-4o-mini');
          }
        } else if (activeProvider === 'anthropic' && cfg?.anthropic_enabled && cfg?.anthropic_key_enc) {
          const key = await decryptSecret(String(cfg.anthropic_key_enc), env.OA_ENCRYPTION_KEY);
          if (key) {
            replyText = await callAnthropic({
              apiKey: key,
              model: String(cfg.anthropic_model || 'claude-sonnet-4-20250514'),
              messages: history,
              systemPrompt,
            });
            providerUsed = 'anthropic';
            modelUsed = String(cfg.anthropic_model || 'claude-sonnet-4-20250514');
          }
        } else if (activeProvider === 'custom' && cfg?.custom_enabled && cfg?.custom_endpoint) {
          const endpoint = String(cfg.custom_endpoint);
          if (isSafeExternalUrl(endpoint)) {
            const key = await decryptSecret(String(cfg.custom_key_enc || ''), env.OA_ENCRYPTION_KEY);
            replyText = await callExternalOpenAICompatible({
              endpoint,
              apiKey: key,
              model: String(cfg.custom_model || 'default'),
              messages: history,
              systemPrompt,
            });
            providerUsed = 'custom';
            modelUsed = String(cfg.custom_model || 'custom');
          }
        }
      } catch {
        // Gracefully fall back to independent local engine below
      }

      if (!replyText) {
        const kb = await env.DB.prepare(
          'SELECT title, category, keywords, content, content_hi FROM knowledge_docs WHERE enabled = 1 LIMIT 50',
        ).all<EngineKnowledgeDoc>();
        const local = await defaultWorkersEngine.generate(lastUser, history.slice(0, -1), kb.results);
        replyText = local.text;
        providerUsed = local.engine;
        modelUsed = local.modelUsed;
      }

      const latencyMs = Math.max(1, Date.now() - startedAt);
      const tokenEstimate = Math.max(1, Math.round(replyText.length / 4));
      const convId = cleanText(body.conversationId, 128);
      let savedMessageId = '';

      if (convId) {
        const conv = await env.DB.prepare('SELECT id FROM conversations WHERE id = ? AND owner_id = ?')
          .bind(convId, user.uid)
          .first();
        if (conv) {
          savedMessageId = newId();
          const now = new Date().toISOString();
          await env.DB.batch([
            env.DB.prepare(
              `INSERT INTO messages (id, owner_id, conversation_id, role, content, model, provider, latency_ms, token_estimate, created_at, updated_at)
               VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?)`,
            ).bind(savedMessageId, user.uid, convId, replyText, modelId, providerUsed, latencyMs, tokenEstimate, now, now),
            env.DB.prepare(
              `UPDATE conversations SET message_count = message_count + 1, last_message_preview = ?, updated_at = ?
               WHERE id = ? AND owner_id = ?`,
            ).bind(replyText.slice(0, 120), now, convId, user.uid),
            env.DB.prepare(
              `UPDATE users SET daily_messages_used = daily_messages_used + 1, total_messages = total_messages + 1, updated_at = ?
               WHERE uid = ?`,
            ).bind(now, user.uid),
          ]);
        }
      }

      return sseResponse(
        [
          { event: 'meta', data: { modelId, requestedProvider: providerUsed } },
          { event: 'delta', data: { text: replyText } },
          {
            event: 'done',
            data: {
              messageId: savedMessageId,
              provider: providerUsed,
              modelUsed,
              latencyMs,
              firstTokenMs: latencyMs,
              tokenEstimate,
              dateKey: getTodayKey(),
            },
          },
        ],
        cors,
      );
    }

    // ---------- Cloudflare R2 Media Storage ----------
    if (method === 'GET' && path === '/api/media') {
      const rows = await env.DB.prepare(
        `SELECT id, original_name as originalName, mime_type as mimeType,
                size_bytes as sizeBytes, kind, created_at as createdAt
         FROM media_files WHERE owner_id = ? ORDER BY created_at DESC LIMIT 100`,
      )
        .bind(user.uid)
        .all();
      const files = (rows.results as Array<Record<string, unknown>>).map((r) => ({
        ...r,
        url: `/api/media/${String(r.id)}/file`,
      }));
      return json({ files }, 200, cors);
    }

    if (method === 'POST' && path === '/api/media/upload') {
      const body = await readJson<{
        filename?: unknown;
        mimeType?: unknown;
        dataBase64?: unknown;
        conversationId?: unknown;
      }>(req, 70 * 1024 * 1024);
      if (!body) return json({ error: 'Invalid upload payload.' }, 400, cors);
      const mimeType = cleanText(body.mimeType, 100).split(';')[0].toLowerCase();
      const rule = ALLOWED_MEDIA[mimeType];
      if (!rule) return json({ error: 'Unsupported file type.' }, 400, cors);
      if (typeof body.dataBase64 !== 'string' || !body.dataBase64.trim()) {
        return json({ error: 'File data is required.' }, 400, cors);
      }

      const cleanB64 = body.dataBase64.replace(/^data:[^;]+;base64,/, '').trim();
      const bin = atob(cleanB64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      if (bytes.byteLength === 0 || bytes.byteLength > rule.maxBytes) {
        return json({ error: `File exceeds ${Math.round(rule.maxBytes / (1024 * 1024))}MB limit.` }, 413, cors);
      }

      const id = newId();
      const ext = mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'bin';
      const r2Key = `${user.uid}/${id}.${ext}`;
      const originalName = cleanText(body.filename, 120).replace(/[\\/:*?"<>|]/g, '_') || `${id}.${ext}`;
      const convId = cleanText(body.conversationId, 128) || null;
      const now = new Date().toISOString();

      await env.MEDIA_BUCKET.put(r2Key, bytes, { httpMetadata: { contentType: mimeType } });
      await env.DB.prepare(
        `INSERT INTO media_files (id, owner_id, conversation_id, original_name, mime_type, size_bytes, r2_key, kind, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(id, user.uid, convId, originalName, mimeType, bytes.byteLength, r2Key, rule.kind, now)
        .run();

      return json(
        {
          file: {
            id,
            originalName,
            mimeType,
            sizeBytes: bytes.byteLength,
            kind: rule.kind,
            url: `/api/media/${id}/file`,
            createdAt: now,
          },
        },
        201,
        cors,
      );
    }

    const mediaFileMatch = path.match(/^\/api\/media\/([^/]+)\/file$/);
    if (method === 'GET' && mediaFileMatch) {
      const rec = await env.DB.prepare(
        'SELECT owner_id, original_name, mime_type, r2_key, kind FROM media_files WHERE id = ?',
      )
        .bind(mediaFileMatch[1])
        .first<{ owner_id: string; original_name: string; mime_type: string; r2_key: string; kind: string }>();
      if (!rec || (rec.owner_id !== user.uid && user.role !== 'admin')) {
        return json({ error: 'File not found.' }, 404, cors);
      }
      const obj = await env.MEDIA_BUCKET.get(rec.r2_key);
      if (!obj) return json({ error: 'File not found.' }, 404, cors);
      const disp = rec.kind === 'document' && rec.mime_type !== 'application/pdf' ? 'attachment' : 'inline';
      return new Response(obj.body, {
        status: 200,
        headers: {
          ...cors,
          'Content-Type': rec.mime_type,
          'Content-Disposition': `${disp}; filename="${rec.original_name.replace(/["\r\n]/g, '')}"`,
          'Cache-Control': 'private, max-age=3600',
        },
      });
    }

    const mediaDelMatch = path.match(/^\/api\/media\/([^/]+)$/);
    if (method === 'DELETE' && mediaDelMatch) {
      const rec = await env.DB.prepare('SELECT id, owner_id, r2_key FROM media_files WHERE id = ?')
        .bind(mediaDelMatch[1])
        .first<{ id: string; owner_id: string; r2_key: string }>();
      if (!rec || (rec.owner_id !== user.uid && user.role !== 'admin')) {
        return json({ error: 'File not found.' }, 404, cors);
      }
      await env.MEDIA_BUCKET.delete(rec.r2_key);
      await env.DB.prepare('DELETE FROM media_files WHERE id = ?').bind(rec.id).run();
      return json({ ok: true }, 200, cors);
    }

    // ---------- Admin Routes ----------
    if (path.startsWith('/api/admin/')) {
      if (user.role !== 'admin') return json({ error: 'Administrator access required.' }, 403, cors);

      if (method === 'GET' && path === '/api/admin/overview') {
        const users = await env.DB.prepare('SELECT COUNT(*) as total FROM users').first<{ total: number }>();
        const msgs = await env.DB.prepare('SELECT COUNT(*) as total FROM messages').first<{ total: number }>();
        const media = await env.DB.prepare(
          'SELECT COUNT(*) as count, COALESCE(SUM(size_bytes), 0) as bytes FROM media_files',
        ).first<{ count: number; bytes: number }>();
        return json(
          {
            totalUsers: users?.total || 0,
            totalMessages: msgs?.total || 0,
            mediaFiles: media?.count || 0,
            mediaBytes: media?.bytes || 0,
          },
          200,
          cors,
        );
      }

      if (method === 'GET' && path === '/api/admin/users') {
        const rows = await env.DB.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 200').all<UserRow>();
        return json({ users: rows.results.map(toPublicUser) }, 200, cors);
      }

      const adminUserMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (method === 'PATCH' && adminUserMatch) {
        const targetUid = adminUserMatch[1];
        const body = await readJson<{ status?: unknown; plan?: unknown }>(req, 8_000);
        if (body?.status === 'active' || body?.status === 'banned') {
          await env.DB.prepare('UPDATE users SET status = ?, updated_at = ? WHERE uid = ?')
            .bind(body.status, new Date().toISOString(), targetUid)
            .run();
          if (body.status === 'banned') {
            await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE uid = ? AND revoked_at IS NULL')
              .bind(new Date().toISOString(), targetUid)
              .run();
          }
          await audit(env, user.uid, 'admin_status_change', 'user', targetUid, `status=${body.status}`);
        }
        if (body?.plan === 'free' || body?.plan === 'premium') {
          await env.DB.prepare('UPDATE users SET plan = ?, updated_at = ? WHERE uid = ?')
            .bind(body.plan, new Date().toISOString(), targetUid)
            .run();
        }
        return json({ ok: true }, 200, cors);
      }
    }

    return json({ error: 'Not found.' }, 404, cors);
  },
};
