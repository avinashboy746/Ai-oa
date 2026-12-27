-- OA AI – Ultimate Edition
-- Cloudflare D1 (SQLite) Initial Schema
-- Designed for 10M+ messages via composite indexes, cursor pagination, and FTS5 search.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  initials TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'premium')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned')),
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  daily_messages_used INTEGER NOT NULL DEFAULT 0,
  daily_date_key TEXT NOT NULL DEFAULT '',
  total_messages INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_status_plan ON users (status, plan);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT NOT NULL DEFAULT '',
  ip_prefix TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  FOREIGN KEY (uid) REFERENCES users (uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_uid ON sessions (uid);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (uid) REFERENCES users (uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_password_resets_uid ON password_resets (uid);
CREATE INDEX IF NOT EXISTS idx_password_resets_expires_at ON password_resets (expires_at);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT 'OA_AI_V1' CHECK (model IN ('OA_AI_V1', 'OA_AI_V2')),
  tool_id TEXT NOT NULL DEFAULT '',
  message_count INTEGER NOT NULL DEFAULT 0,
  last_message_preview TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users (uid) ON DELETE CASCADE
);

-- Fast sidebar listing per user (pinned first, newest updated)
CREATE INDEX IF NOT EXISTS idx_conversations_owner_updated
  ON conversations (owner_id, pinned DESC, updated_at DESC, id DESC);

-- Messages table engineered for 10,000,000+ rows:
-- * Integer monotonic `seq` enables O(log N) keyset/cursor pagination without slow OFFSET scans
-- * Composite indexes isolate queries strictly by owner_id and conversation_id
CREATE TABLE IF NOT EXISTS messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT 'OA_AI_V1',
  provider TEXT NOT NULL DEFAULT 'local',
  latency_ms INTEGER NOT NULL DEFAULT 0,
  token_estimate INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users (uid) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_seq
  ON messages (conversation_id, seq DESC);

CREATE INDEX IF NOT EXISTS idx_messages_owner_created
  ON messages (owner_id, created_at DESC, seq DESC);

CREATE INDEX IF NOT EXISTS idx_messages_model_metrics
  ON messages (role, model, seq DESC)
  WHERE latency_ms > 0 AND token_estimate > 0;

-- Full-Text Search (FTS5) index for instant private message search at 10M+ scale
CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
  content,
  content='messages',
  content_rowid='seq',
  tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts (rowid, content) VALUES (new.seq, new.content);
END;

CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
  INSERT INTO messages_fts (messages_fts, rowid, content) VALUES ('delete', old.seq, old.content);
END;

CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE OF content ON messages BEGIN
  INSERT INTO messages_fts (messages_fts, rowid, content) VALUES ('delete', old.seq, old.content);
  INSERT INTO messages_fts (rowid, content) VALUES (new.seq, new.content);
END;

-- Media metadata table (binary payloads stored exclusively in Cloudflare R2, NEVER in D1)
CREATE TABLE IF NOT EXISTS media_files (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  conversation_id TEXT,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video', 'document')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users (uid) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_media_owner_created
  ON media_files (owner_id, created_at DESC);

-- Encrypted per-user optional external AI provider configurations (AES-256-GCM)
CREATE TABLE IF NOT EXISTS user_ai_configs (
  owner_id TEXT PRIMARY KEY,
  active_provider TEXT NOT NULL DEFAULT 'default'
    CHECK (active_provider IN ('default', 'openai', 'anthropic', 'custom')),
  openai_enabled INTEGER NOT NULL DEFAULT 0,
  openai_model TEXT NOT NULL DEFAULT 'gpt-4o-mini',
  openai_key_enc TEXT,
  openai_key_hint TEXT,
  anthropic_enabled INTEGER NOT NULL DEFAULT 0,
  anthropic_model TEXT NOT NULL DEFAULT 'claude-sonnet-4-20250514',
  anthropic_key_enc TEXT,
  anthropic_key_hint TEXT,
  custom_enabled INTEGER NOT NULL DEFAULT 0,
  custom_model TEXT NOT NULL DEFAULT '',
  custom_endpoint TEXT NOT NULL DEFAULT '',
  custom_key_enc TEXT,
  custom_key_hint TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users (uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY CHECK (id IN ('free', 'premium')),
  name TEXT NOT NULL,
  monthly_price INTEGER NOT NULL DEFAULT 0,
  daily_message_limit INTEGER NOT NULL DEFAULT 30,
  allow_v2 INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS model_configs (
  id TEXT PRIMARY KEY CHECK (id IN ('OA_AI_V1', 'OA_AI_V2')),
  display_name TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'oa_local_engine',
  model_name TEXT NOT NULL,
  fallback_provider TEXT NOT NULL DEFAULT 'none',
  thinking_level TEXT NOT NULL DEFAULT 'low',
  system_prompt TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_docs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  keywords TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  content_hi TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits (reset_at);

CREATE TABLE IF NOT EXISTS security_logs (
  id TEXT PRIMARY KEY,
  actor_uid TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_security_logs_created_at
  ON security_logs (created_at DESC);
