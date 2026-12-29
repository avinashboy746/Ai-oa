import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_MODEL_CONFIGS,
  DEFAULT_PLANS,
  DEFAULT_PLUGINS,
  DEFAULT_SETTINGS,
} from '../src/lib/defaults.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  type AuditLog,
  type ChatMessage,
  type Conversation,
  type DatasetBatchRecord,
  type KnowledgeDoc,
  type ModelConfig,
  type ModelId,
  type ModelVersionRecord,
  type PlanId,
  type PluginDefinition,
  type ReviewItem,
  type SubscriptionPlan,
  type SystemSettings,
  type ThemeMode,
  type TrainingJobRecord,
  type UsageRecord,
  type UserAiConfigPublic,
  type UserAiProviderMode,
  type UserPluginState,
  type UserProfile,
  type UserStatus,
} from '../src/types/oa.ts';

const DATA_DIR = process.env['VERCEL']
  ? path.join('/tmp', '.oa_data')
  : path.resolve('.oa_data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret');
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface StoredProviderSecretConfig {
  enabled: boolean;
  apiKeyEnc?: string;
  keyHint?: string;
  model?: string;
  endpoint?: string;
}

export interface StoredUserAiConfig {
  activeProvider: UserAiProviderMode;
  openai: StoredProviderSecretConfig;
  anthropic: StoredProviderSecretConfig;
  custom: StoredProviderSecretConfig;
}

export interface StoredUser extends UserProfile {
  passwordHash: string;
  aiConfig?: StoredUserAiConfig;
}

export interface StoredReview {
  id: string;
  ownerId: string;
  displayName: string;
  initials: string;
  rating: number;
  comment: string;
  modelTag: ModelId;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSession {
  tokenHash: string;
  uid: string;
  createdAt: string;
  expiresAt: string;
}

export interface StoredPasswordReset {
  tokenHash: string;
  uid: string;
  createdAt: string;
  expiresAt: string;
  used: boolean;
}

export interface StoredMediaFile {
  id: string;
  ownerId: string;
  conversationId?: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  kind: 'image' | 'video' | 'document';
  createdAt: string;
}

export interface DatabaseSchema {
  users: Record<string, StoredUser>;
  conversations: Record<string, Conversation>;
  messages: Record<string, ChatMessage>;
  usageRecords: Record<string, UsageRecord>;
  plans: Record<string, SubscriptionPlan>;
  plugins: Record<string, PluginDefinition>;
  modelConfigs: Record<string, ModelConfig>;
  settings: SystemSettings;
  userPlugins: Record<string, UserPluginState>;
  auditLogs: AuditLog[];
  modelVersions: Record<string, ModelVersionRecord>;
  datasetBatches: Record<string, DatasetBatchRecord>;
  trainingJobs: Record<string, TrainingJobRecord>;
  knowledgeDocs: Record<string, KnowledgeDoc>;
  reviews: Record<string, StoredReview>;
  sessions: Record<string, StoredSession>;
  passwordResets: Record<string, StoredPasswordReset>;
  mediaFiles: Record<string, StoredMediaFile>;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function loadSessionSecret(): string {
  const fromEnv = process.env['OA_SESSION_SECRET']?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  try {
    ensureDataDir();
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
    return generated;
  } catch (err) {
    console.warn(
      '[OA AI] Unable to persist session secret file; using ephemeral secret:',
      err instanceof Error ? err.message : err,
    );
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadSessionSecret();
const KEY_CIPHER_KEY = crypto
  .createHash('sha256')
  .update(process.env['OA_ENCRYPTION_KEY']?.trim() || `${SESSION_SECRET}:oa-ai-keys`)
  .digest();

export function encryptApiKey(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY_CIPHER_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptApiKey(payload?: string): string {
  if (!payload) return '';
  const parts = payload.split('.');
  if (parts.length !== 3) return '';
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY_CIPHER_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskApiKey(plain: string): string {
  const trimmed = plain.trim();
  if (!trimmed) return '';
  if (trimmed.length < 16) return `••••${trimmed.slice(-2)}`;
  return `${trimmed.slice(0, 3)}...${trimmed.slice(-4)}`;
}

export function getUserPublicAiConfig(user: StoredUser): UserAiConfigPublic {
  const cfg = user.aiConfig;
  return {
    activeProvider: cfg?.activeProvider ?? 'default',
    openai: {
      enabled: Boolean(cfg?.openai?.enabled),
      hasKey: Boolean(cfg?.openai?.apiKeyEnc),
      keyHint: cfg?.openai?.keyHint || '',
      model: cfg?.openai?.model || 'gpt-4o-mini',
    },
    anthropic: {
      enabled: Boolean(cfg?.anthropic?.enabled),
      hasKey: Boolean(cfg?.anthropic?.apiKeyEnc),
      keyHint: cfg?.anthropic?.keyHint || '',
      model: cfg?.anthropic?.model || 'claude-sonnet-4-20250514',
    },
    custom: {
      enabled: Boolean(cfg?.custom?.enabled),
      hasKey: Boolean(cfg?.custom?.apiKeyEnc),
      keyHint: cfg?.custom?.keyHint || '',
      model: cfg?.custom?.model || '',
      endpoint: cfg?.custom?.endpoint || '',
    },
  };
}

export interface ResolvedUserAiOverride {
  provider: 'openai' | 'anthropic' | 'custom';
  apiKey: string;
  model?: string;
  endpoint?: string;
}

export function resolveUserAiOverride(user: StoredUser): ResolvedUserAiOverride | null {
  const cfg = user.aiConfig;
  if (!cfg || cfg.activeProvider === 'default') return null;

  if (cfg.activeProvider === 'openai' && cfg.openai?.enabled && cfg.openai?.apiKeyEnc) {
    const apiKey = decryptApiKey(cfg.openai.apiKeyEnc);
    if (!apiKey) return null;
    return { provider: 'openai', apiKey, model: cfg.openai.model || 'gpt-4o-mini' };
  }
  if (cfg.activeProvider === 'anthropic' && cfg.anthropic?.enabled && cfg.anthropic?.apiKeyEnc) {
    const apiKey = decryptApiKey(cfg.anthropic.apiKeyEnc);
    if (!apiKey) return null;
    return {
      provider: 'anthropic',
      apiKey,
      model: cfg.anthropic.model || 'claude-sonnet-4-20250514',
    };
  }
  if (cfg.activeProvider === 'custom' && cfg.custom?.enabled && cfg.custom?.endpoint) {
    const apiKey = cfg.custom.apiKeyEnc ? decryptApiKey(cfg.custom.apiKeyEnc) : '';
    return {
      provider: 'custom',
      apiKey,
      model: cfg.custom.model || 'default-model',
      endpoint: cfg.custom.endpoint,
    };
  }
  return null;
}

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function sanitizeUsername(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 36);
  return cleaned.length >= 2 ? cleaned : `user_${crypto.randomBytes(3).toString('hex')}`;
}

export function newId(): string {
  return crypto.randomBytes(12).toString('hex');
}

const PBKDF2_ITERATIONS = 100000;
const SESSION_COOKIE_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const RESET_TOKEN_TTL_MS = 1000 * 60 * 30;

export function hashOpaqueToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function isValidEmail(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  if (email.length < 5 || email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')
    .toString('hex');
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash) return false;
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const salt = parts[2];
    const keyHex = parts[3];
    if (!Number.isFinite(iterations) || iterations < 10000 || !salt || !keyHex) return false;
    const expected = Buffer.from(keyHex, 'hex');
    const derived = crypto.pbkdf2Sync(password, salt, iterations, expected.length, 'sha256');
    if (expected.length !== derived.length) return false;
    return crypto.timingSafeEqual(expected, derived);
  }
  // Legacy scrypt format fallback (auto-upgraded to PBKDF2 on login)
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

export function createSession(uid: string): string {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashOpaqueToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_COOKIE_TTL_MS);
  db.sessions[tokenHash] = {
    tokenHash,
    uid,
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
  // Prune expired sessions lazily
  const nowIso = now.toISOString();
  for (const [key, sess] of Object.entries(db.sessions)) {
    if (sess.expiresAt <= nowIso) delete db.sessions[key];
  }
  saveDb();
  return rawToken;
}

export function getUserFromSessionToken(rawToken?: string): StoredUser | null {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 20) return null;
  const db = getDb();
  const tokenHash = hashOpaqueToken(rawToken.trim());
  const sess = db.sessions[tokenHash];
  if (!sess) return null;
  if (Date.parse(sess.expiresAt) <= Date.now()) {
    delete db.sessions[tokenHash];
    saveDb();
    return null;
  }
  const user = db.users[sess.uid];
  if (!user || user.status === 'banned') return null;
  return user;
}

const SESSION_SLIDE_THRESHOLD_MS = 1000 * 60 * 60 * 24 * 20; // Renew when < 20 days remain

export function refreshSession(rawToken?: string): { user: StoredUser; renewed: boolean } | null {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 20) return null;
  const db = getDb();
  const tokenHash = hashOpaqueToken(rawToken.trim());
  const sess = db.sessions[tokenHash];
  if (!sess) return null;
  const expiresMs = Date.parse(sess.expiresAt);
  const nowMs = Date.now();
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    delete db.sessions[tokenHash];
    saveDb();
    return null;
  }
  const user = db.users[sess.uid];
  if (!user || user.status === 'banned') return null;

  let renewed = false;
  if (expiresMs - nowMs < SESSION_SLIDE_THRESHOLD_MS) {
    sess.expiresAt = new Date(nowMs + SESSION_COOKIE_TTL_MS).toISOString();
    saveDb();
    renewed = true;
  }
  return { user, renewed };
}

export function revokeSession(rawToken?: string): void {
  if (!rawToken) return;
  const db = getDb();
  const tokenHash = hashOpaqueToken(rawToken.trim());
  if (db.sessions[tokenHash]) {
    delete db.sessions[tokenHash];
    saveDb();
  }
}

export function revokeAllUserSessions(uid: string): void {
  const db = getDb();
  let changed = false;
  for (const [key, sess] of Object.entries(db.sessions)) {
    if (sess.uid === uid) {
      delete db.sessions[key];
      changed = true;
    }
  }
  if (changed) saveDb();
}

export function createPasswordResetToken(email: string): { token: string; user: StoredUser } | null {
  const db = getDb();
  const cleanEmail = email.trim().toLowerCase();
  const user = Object.values(db.users).find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user || user.status === 'banned') return null;

  // Invalidate prior unused tokens for this user
  for (const rec of Object.values(db.passwordResets)) {
    if (rec.uid === user.uid && !rec.used) rec.used = true;
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashOpaqueToken(rawToken);
  const now = new Date();
  db.passwordResets[tokenHash] = {
    tokenHash,
    uid: user.uid,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS).toISOString(),
    used: false,
  };
  saveDb();
  return { token: rawToken, user };
}

export function consumePasswordResetToken(
  rawToken: string,
  newPassword: string,
): { ok: true; user: StoredUser } | { ok: false; error: string } {
  const db = getDb();
  if (!rawToken || rawToken.length < 20) {
    return { ok: false, error: 'Invalid or expired password reset link.' };
  }
  const tokenHash = hashOpaqueToken(rawToken.trim());
  const rec = db.passwordResets[tokenHash];
  if (!rec || rec.used || Date.parse(rec.expiresAt) <= Date.now()) {
    return { ok: false, error: 'This password reset link is invalid or has expired.' };
  }
  const user = db.users[rec.uid];
  if (!user || user.status === 'banned') {
    return { ok: false, error: 'Account unavailable.' };
  }
  rec.used = true;
  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = new Date().toISOString();
  revokeAllUserSessions(user.uid);
  appendAuditLog(user.uid, 'password_reset', 'user', user.uid, 'Password reset via secure token');
  saveDb();
  return { ok: true, user };
}

export function signSessionToken(uid: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ uid, iat: now, exp: now + TOKEN_TTL_SECONDS }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { uid: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

function defaultDatabase(): DatabaseSchema {
  const plans: Record<string, SubscriptionPlan> = {};
  for (const p of DEFAULT_PLANS) plans[p.id] = { ...p, updatedAt: new Date().toISOString() };

  const plugins: Record<string, PluginDefinition> = {};
  for (const pl of DEFAULT_PLUGINS) plugins[pl.id] = { ...pl, updatedAt: new Date().toISOString() };

  const modelConfigs: Record<string, ModelConfig> = {};
  for (const m of DEFAULT_MODEL_CONFIGS) {
    modelConfigs[m.id] = { ...m, updatedAt: new Date().toISOString() };
  }

  return {
    users: {},
    conversations: {},
    messages: {},
    usageRecords: {},
    plans,
    plugins,
    modelConfigs,
    settings: { ...DEFAULT_SETTINGS, updatedAt: new Date().toISOString() },
    userPlugins: {},
    auditLogs: [],
    modelVersions: {},
    datasetBatches: {},
    trainingJobs: {},
    knowledgeDocs: {},
    reviews: {},
    sessions: {},
    passwordResets: {},
    mediaFiles: {},
  };
}

let dbCache: DatabaseSchema | null = null;

const DB_BACKUP_FILE = `${DB_FILE}.bak`;

function parseDbObject(raw: string): DatabaseSchema {
  const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
  const base = defaultDatabase();
  return {
    ...base,
    ...parsed,
    plans: parsed.plans && Object.keys(parsed.plans).length ? parsed.plans : base.plans,
    plugins:
      parsed.plugins && Object.keys(parsed.plugins).length ? parsed.plugins : base.plugins,
    modelConfigs:
      parsed.modelConfigs && Object.keys(parsed.modelConfigs).length
        ? parsed.modelConfigs
        : base.modelConfigs,
    settings: parsed.settings ?? base.settings,
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    reviews: parsed.reviews && typeof parsed.reviews === 'object' ? parsed.reviews : {},
    sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
    passwordResets:
      parsed.passwordResets && typeof parsed.passwordResets === 'object'
        ? parsed.passwordResets
        : {},
    mediaFiles:
      parsed.mediaFiles && typeof parsed.mediaFiles === 'object' ? parsed.mediaFiles : {},
  };
}

export function getDb(): DatabaseSchema {
  if (dbCache) return dbCache;
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      dbCache = parseDbObject(raw);
      return dbCache;
    } catch (err) {
      // Quarantine corrupted DB file instead of silently wiping user records
      const quarantineFile = `${DB_FILE}.corrupt.${Date.now()}.json`;
      try {
        fs.copyFileSync(DB_FILE, quarantineFile);
        console.error(
          `[OA AI] DB parse failed; quarantined corrupt file to ${quarantineFile}:`,
          err instanceof Error ? err.message : err,
        );
      } catch {
        console.error('[OA AI] DB parse failed:', err instanceof Error ? err.message : err);
      }
      // Attempt recovery from last known-good backup file
      if (fs.existsSync(DB_BACKUP_FILE)) {
        try {
          const bakRaw = fs.readFileSync(DB_BACKUP_FILE, 'utf8');
          dbCache = parseDbObject(bakRaw);
          console.warn('[OA AI] Recovered database from backup file db.json.bak');
          saveDb();
          return dbCache;
        } catch (bakErr) {
          console.error(
            '[OA AI] Backup DB parse also failed:',
            bakErr instanceof Error ? bakErr.message : bakErr,
          );
        }
      }
    }
  }
  dbCache = defaultDatabase();
  saveDb();
  return dbCache;
}

export function saveDb(): boolean {
  if (!dbCache) return false;
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    ensureDataDir();
    const serialized = JSON.stringify(dbCache, null, 2);
    fs.writeFileSync(tmpFile, serialized, { mode: 0o600 });
    // Maintain a last known-good backup before swapping in the new file
    if (fs.existsSync(DB_FILE)) {
      try {
        fs.copyFileSync(DB_FILE, DB_BACKUP_FILE);
      } catch {
        // Non-fatal backup copy failure
      }
    }
    fs.renameSync(tmpFile, DB_FILE);
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // Ignore tmp cleanup error
    }
    console.error('[OA AI] Unable to persist DB file:', err instanceof Error ? err.message : err);
    return false;
  }
}

export function toPublicUser(user: StoredUser): UserProfile {
  const { passwordHash: _ignoredPass, aiConfig: _ignoredAi, ...rest } = user;
  const today = getTodayDateKey();
  if (rest.dailyResetDate !== today) {
    return { ...rest, dailyMessagesUsed: 0, dailyResetDate: today };
  }
  return rest;
}

export function toPublicReview(review: StoredReview, viewerUid?: string): ReviewItem {
  return {
    id: review.id,
    displayName: review.displayName,
    initials: review.initials,
    rating: review.rating,
    comment: review.comment,
    modelTag: review.modelTag,
    isOwner: Boolean(viewerUid && review.ownerId === viewerUid),
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

function getEnvAdminConfig(): { username: string; email: string; password: string } | null {
  const password = process.env['OA_ADMIN_PASSWORD']?.trim() || '';
  if (!password) return null;
  const email = (process.env['OA_ADMIN_EMAIL']?.trim() || BOOTSTRAPPED_ADMIN_EMAIL).toLowerCase();
  const username = sanitizeUsername(process.env['OA_ADMIN_USERNAME']?.trim() || 'admin');
  return { username, email, password };
}

export function isAdminSetupRequired(): boolean {
  if (getEnvAdminConfig()) return false;
  const db = getDb();
  return !Object.values(db.users).some((u) => u.role === 'admin');
}

export function bootstrapFirstAdmin(input: {
  username: string;
  email: string;
  password: string;
}): { token: string; user: UserProfile } | { error: string; status: number } {
  if (!isAdminSetupRequired()) {
    return { error: 'Administrator account is already configured. Please sign in instead.', status: 403 };
  }
  const db = getDb();
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanUsername = sanitizeUsername(input.username.trim());
  const displayName = input.username.trim().slice(0, 80) || cleanUsername;

  if (!cleanEmail.includes('@') || cleanEmail.length < 5 || cleanEmail.length > 254) {
    return { error: 'Please enter a valid admin email address.', status: 400 };
  }
  if (input.username.trim().length < 2) {
    return { error: 'Admin username must be at least 2 characters long.', status: 400 };
  }
  if (input.password.length < 6) {
    return { error: 'Admin password must be at least 6 characters long.', status: 400 };
  }

  for (const existing of Object.values(db.users)) {
    if (existing.email.toLowerCase() === cleanEmail || existing.username.toLowerCase() === cleanUsername.toLowerCase()) {
      // Promote existing account atomically during first-time setup if email+username are unused or owned by setup
      return { error: 'That email or username is already registered. Use a unique admin email/username.', status: 409 };
    }
  }

  const uid = newId();
  const now = new Date().toISOString();
  const stored: StoredUser = {
    uid,
    email: cleanEmail,
    username: cleanUsername,
    displayName,
    bio: '',
    avatarUrl: '',
    initials: makeInitials(displayName),
    plan: 'premium',
    role: 'admin',
    status: 'active',
    theme: 'dark',
    totalMessages: 0,
    dailyMessagesUsed: 0,
    dailyResetDate: getTodayDateKey(),
    createdAt: now,
    updatedAt: now,
    passwordHash: hashPassword(input.password),
  };

  db.users[uid] = stored;
  appendAuditLog(uid, 'admin_setup', 'user', uid, `Initial admin account created for ${cleanUsername}`);
  saveDb();

  return { token: signSessionToken(uid), user: toPublicUser(stored) };
}

export function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function resetDailyIfNeeded(user: StoredUser): void {
  const today = getTodayDateKey();
  if (user.dailyResetDate !== today) {
    user.dailyMessagesUsed = 0;
    user.dailyResetDate = today;
  }
}

export function appendAuditLog(
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string,
  severity: 'info' | 'warning' | 'error' = 'info',
): void {
  const db = getDb();
  db.auditLogs.unshift({
    id: newId(),
    actorId,
    action: action.slice(0, 100),
    targetType: targetType.slice(0, 60),
    targetId: targetId.slice(0, 128),
    details: details.slice(0, 500),
    severity,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 200) db.auditLogs.length = 200;
}

export function registerAccount(input: {
  username: string;
  email: string;
  password: string;
}): { token: string; user: UserProfile } | { error: string; status: number } {
  const db = getDb();
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanUsername = sanitizeUsername(input.username.trim());
  const displayName = input.username.trim().slice(0, 80) || cleanUsername;

  if (!cleanEmail.includes('@') || cleanEmail.length < 5 || cleanEmail.length > 254) {
    return { error: 'Please enter a valid email address.', status: 400 };
  }
  if (input.username.trim().length < 2) {
    return { error: 'Username must be at least 2 characters long.', status: 400 };
  }
  if (input.password.length < 6) {
    return { error: 'Password must be at least 6 characters long.', status: 400 };
  }

  for (const existing of Object.values(db.users)) {
    if (existing.email.toLowerCase() === cleanEmail) {
      return {
        error: 'An account with this email already exists. Please sign in instead.',
        status: 409,
      };
    }
    if (existing.username.toLowerCase() === cleanUsername.toLowerCase()) {
      return {
        error: 'That username is already taken. Please pick another username.',
        status: 409,
      };
    }
  }

  const uid = newId();
  const now = new Date().toISOString();
  const isAdmin = cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const stored: StoredUser = {
    uid,
    email: cleanEmail,
    username: cleanUsername,
    displayName,
    bio: '',
    avatarUrl: '',
    initials: makeInitials(displayName),
    plan: isAdmin ? 'premium' : db.settings.defaultPlan || 'free',
    role: isAdmin ? 'admin' : 'user',
    status: 'active',
    theme: 'dark',
    totalMessages: 0,
    dailyMessagesUsed: 0,
    dailyResetDate: getTodayDateKey(),
    createdAt: now,
    updatedAt: now,
    passwordHash: hashPassword(input.password),
  };

  db.users[uid] = stored;
  appendAuditLog(uid, 'register', 'user', uid, `Account created for ${cleanUsername}`);
  saveDb();

  return { token: signSessionToken(uid), user: toPublicUser(stored) };
}

export function loginAccount(
  identifier: string,
  password: string,
): { token: string; user: UserProfile } | { error: string; status: number } {
  const db = getDb();
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId || !password) {
    return { error: 'Please enter your username/email and password.', status: 400 };
  }

  // Env-configured admin credentials always take precedence when set
  const envAdmin = getEnvAdminConfig();
  if (
    envAdmin &&
    (cleanId === envAdmin.email || cleanId === envAdmin.username.toLowerCase()) &&
    timingSafeStringMatch(password, envAdmin.password)
  ) {
    let adminUser = Object.values(db.users).find(
      (u) =>
        u.email.toLowerCase() === envAdmin.email ||
        u.username.toLowerCase() === envAdmin.username.toLowerCase(),
    );
    const now = new Date().toISOString();
    if (!adminUser) {
      const uid = newId();
      adminUser = {
        uid,
        email: envAdmin.email,
        username: envAdmin.username,
        displayName: envAdmin.username,
        bio: '',
        avatarUrl: '',
        initials: makeInitials(envAdmin.username),
        plan: 'premium',
        role: 'admin',
        status: 'active',
        theme: 'dark',
        totalMessages: 0,
        dailyMessagesUsed: 0,
        dailyResetDate: getTodayDateKey(),
        createdAt: now,
        updatedAt: now,
        passwordHash: hashPassword(envAdmin.password),
      };
      db.users[uid] = adminUser;
    } else {
      adminUser.role = 'admin';
      adminUser.plan = 'premium';
      adminUser.status = 'active';
      adminUser.updatedAt = now;
    }
    resetDailyIfNeeded(adminUser);
    saveDb();
    return { token: signSessionToken(adminUser.uid), user: toPublicUser(adminUser) };
  }

  const user = Object.values(db.users).find(
    (u) => u.email.toLowerCase() === cleanId || u.username.toLowerCase() === cleanId,
  );
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return {
      error: 'Incorrect username/email or password. If you are new, click Create Account first.',
      status: 401,
    };
  }
  if (user.status === 'banned') {
    return { error: 'This account has been suspended by an administrator.', status: 403 };
  }

  // Seamlessly upgrade legacy scrypt hashes to PBKDF2-SHA256 on successful sign-in
  if (!user.passwordHash.startsWith('pbkdf2$')) {
    user.passwordHash = hashPassword(password);
  }
  resetDailyIfNeeded(user);
  user.updatedAt = new Date().toISOString();
  saveDb();

  return { token: signSessionToken(user.uid), user: toPublicUser(user) };
}

export function getUserFromAuthHeader(authHeader?: string): StoredUser | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const verified = verifySessionToken(token);
  if (!verified) return null;
  const db = getDb();
  const user = db.users[verified.uid];
  if (!user || user.status === 'banned') return null;
  return user;
}

export function resetDefaults(): void {
  const db = getDb();
  const now = new Date().toISOString();
  for (const p of DEFAULT_PLANS) db.plans[p.id] = { ...p, updatedAt: now };
  for (const m of DEFAULT_MODEL_CONFIGS) db.modelConfigs[m.id] = { ...m, updatedAt: now };
  for (const pl of DEFAULT_PLUGINS) db.plugins[pl.id] = { ...pl, updatedAt: now };
  db.settings = { ...DEFAULT_SETTINGS, updatedAt: now };
  saveDb();
}

export function findMessageByClientId(
  convId: string,
  ownerId: string,
  clientMessageId: string,
): ChatMessage | null {
  if (!clientMessageId) return null;
  const db = getDb();
  return (
    Object.values(db.messages).find(
      (m) =>
        m.conversationId === convId &&
        m.ownerId === ownerId &&
        m.clientMessageId === clientMessageId,
    ) ?? null
  );
}

export function upsertAssistantMessageCheckpoint(input: {
  messageId: string;
  uid: string;
  convId: string;
  model: ModelId;
  content: string;
  provider: string;
  latencyMs: number;
  tokenEstimate: number;
  partial: boolean;
  countUsage: boolean;
}): { message: ChatMessage; conversation: Conversation | null; user: UserProfile | null; saved: boolean } {
  const db = getDb();
  const now = new Date().toISOString();
  const safeContent = input.content.slice(0, 120000);
  const existingMsg = db.messages[input.messageId];

  const msg: ChatMessage = existingMsg && existingMsg.ownerId === input.uid
    ? {
        ...existingMsg,
        content: safeContent,
        model: input.model,
        provider: input.provider,
        latencyMs: input.latencyMs,
        tokenEstimate: input.tokenEstimate,
        partial: input.partial,
        updatedAt: now,
      }
    : {
        id: input.messageId,
        ownerId: input.uid,
        conversationId: input.convId,
        role: 'assistant',
        content: safeContent,
        model: input.model,
        provider: input.provider,
        latencyMs: input.latencyMs,
        tokenEstimate: input.tokenEstimate,
        partial: input.partial,
        createdAt: now,
        updatedAt: now,
      };
  db.messages[msg.id] = msg;

  const conv = db.conversations[input.convId] ?? null;
  if (conv && conv.ownerId === input.uid) {
    const convCount = Object.values(db.messages).filter((m) => m.conversationId === input.convId).length;
    conv.messageCount = convCount;
    conv.lastMessagePreview = safeContent.slice(0, 120);
    conv.model = input.model;
    conv.updatedAt = now;
  }

  const user = db.users[input.uid] ?? null;
  if (user && input.countUsage) {
    resetDailyIfNeeded(user);
    user.totalMessages += 1;
    user.dailyMessagesUsed += 1;
    user.updatedAt = now;

    const today = getTodayDateKey();
    const usageId = `${input.uid}_${today}`;
    const existingUsage = db.usageRecords[usageId] ?? {
      id: usageId,
      ownerId: input.uid,
      dateKey: today,
      messagesCount: 0,
      v1Count: 0,
      v2Count: 0,
      tokensEstimated: 0,
      updatedAt: now,
    };
    existingUsage.messagesCount += 1;
    if (input.model === 'OA_AI_V1') existingUsage.v1Count += 1;
    else existingUsage.v2Count += 1;
    existingUsage.tokensEstimated += input.tokenEstimate;
    existingUsage.updatedAt = now;
    db.usageRecords[usageId] = existingUsage;
  }

  const saved = saveDb();
  return { message: msg, conversation: conv, user: user ? toPublicUser(user) : null, saved };
}

export function recordAssistantMessageStats(
  uid: string,
  convId: string,
  model: ModelId,
  content: string,
  provider: string,
  latencyMs: number,
  tokenEstimate: number,
): { message: ChatMessage; conversation: Conversation | null; user: UserProfile | null } {
  const res = upsertAssistantMessageCheckpoint({
    messageId: newId(),
    uid,
    convId,
    model,
    content,
    provider,
    latencyMs,
    tokenEstimate,
    partial: false,
    countUsage: true,
  });
  return { message: res.message, conversation: res.conversation, user: res.user };
}

export type { PlanId, ThemeMode, UserStatus };
