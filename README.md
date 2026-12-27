# OA AI — Ultimate Edition

**Premium Black & Gold AI Workspace** featuring PBKDF2-SHA256 authentication with `HttpOnly` cookie sessions, an independent zero-API-key local engine (English, Hindi & Hinglish), encrypted optional provider keys, voice input & speech playback, media vault uploads, YouTube embed previews, and a production **Cloudflare Workers + D1 + R2** deployment package.

## Project Structure

```text
├── src/                        # React 19 + TypeScript + Tailwind CSS frontend
│   ├── components/             # OALogo, SiteShell, MarkdownMessage (+ YouTube cards), MediaVaultSection, ApiConfigModal, ModelBenchmarkTab, VoiceInputButton
│   ├── contexts/               # AuthContext (HttpOnly cookie session check), ThemeContext (Dark/Light)
│   ├── lib/api.ts              # Fetch client (credentials: 'include', no localStorage tokens)
│   └── pages/                  # HomePage, AuthPages (Login, Register, Forgot/Reset), ChatPage, ToolsAndPluginsPages, SettingsPage, AdminPage
├── server.ts                   # Live preview & self-hosted Node/Express runtime (port 3000)
├── server/
│   ├── store.ts                # PBKDF2-SHA256 password hashing, revocable sessions, single-use reset tokens, AES-256-GCM API key storage
│   ├── localEngine.ts          # Independent zero-API-key engine + replaceable ModelInferenceAdapter interface
│   ├── aiAdapters.ts           # Streaming multi-provider adapter with local engine fallback
│   └── security.ts             # Rate limiter, security headers, SSRF URL validator
├── cloudflare/                 # Production Cloudflare Workers + D1 + R2 backend
│   ├── wrangler.jsonc          # D1 database & R2 bucket bindings
│   ├── migrations/
│   │   ├── 0001_initial.sql    # 10M+ message ready D1 schema (composite indexes, cursor pagination, FTS5 search)
│   │   └── 0002_seed.sql       # Plans, model configs, settings, and knowledge FAQ seeds (no hardcoded passwords)
│   └── src/
│       ├── index.ts            # Workers HTTP API (CORS, cookies, auth, chat, FTS5 search, R2 media, admin)
│       ├── crypto.ts           # Web Crypto PBKDF2-SHA256, SHA-256, AES-256-GCM
│       └── localEngine.ts      # Workers-compatible zero-API-key engine
└── .env.example                # Environment variable template (never commit real secrets)
```

## Local Development (AI Studio / Node.js)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your secrets (`OA_ENCRYPTION_KEY`, `OA_SESSION_SECRET`, optional AI provider keys).
3. Start the server on port `3000`:
   ```bash
   npm run dev
   ```
4. Local preview stores accounts and chats in `.oa_data/db.json` (gitignored) and uploaded files in `.oa_data/uploads/`.

## Production Deployment (Cloudflare Pages + Workers + D1 + R2)

### 1. Create D1 Database & R2 Bucket

```bash
cd cloudflare
npm install
npx wrangler login
npx wrangler d1 create oa-ai-db
npx wrangler r2 bucket create oa-ai-media
```

Copy the returned `database_id` into `cloudflare/wrangler.jsonc`.

### 2. Apply Migrations & Seed Data

```bash
# Local testing with Wrangler
npm run db:migrate:local
npm run db:seed:local

# Production D1 database
npm run db:migrate:remote
npm run db:seed:remote
```

### 3. Configure Secrets & CORS Origins

```bash
# Strong random master key for encrypting optional user API keys in D1
npx wrangler secret put OA_ENCRYPTION_KEY

# Optional: Resend API key for sending password reset tokens by email
npx wrangler secret put RESEND_API_KEY
```

Update `ALLOWED_ORIGINS` in `cloudflare/wrangler.jsonc` to your exact Cloudflare Pages / custom domain URL (comma-separated, e.g. `https://oa-ai.pages.dev,https://app.yourdomain.com`).

> **Cookie & Domain Note:** For the best browser compatibility with `HttpOnly; Secure; SameSite=Lax` cookies, route both frontend and API under the same parent domain (e.g. `app.yourdomain.com` for Pages and `app.yourdomain.com/api/*` via Worker Routes). If hosting frontend and Worker on different origins, set `COOKIE_SAMESITE` to `"None"` and ensure `ALLOWED_ORIGINS` contains the exact frontend origin (never `*` with credentials).

### 4. Deploy Worker & Promote Your First Admin

```bash
# Deploy Workers API
npm run deploy

# After registering your own account through /register, promote it to admin in D1:
npx wrangler d1 execute oa-ai-db --remote \
  --command "UPDATE users SET role='admin', plan='premium' WHERE email='you@yourdomain.com';"
```

### 5. Deploy React Frontend to Cloudflare Pages

1. From the repo root, build with `npm run build` (outputs to `dist/`).
2. Connect the GitHub repository to **Cloudflare Pages**:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Add a Worker Route mapping `yourdomain.com/api/*` to `oa-ai-worker`.

## Security Highlights

- **No Plain-Text Passwords:** All passwords are hashed with **PBKDF2-SHA256** (100,000 iterations + per-user random salt).
- **HttpOnly Cookie Sessions:** No auth tokens are stored in `localStorage`; sessions are revocable server-side and validated on every protected route.
- **Private User Data:** Every conversation, message, search query, and media file is scoped by authenticated `owner_id`.
- **Single-Use Password Resets:** Tokens are hashed with SHA-256, expire in 30 minutes, never leak in API responses, and revoke all existing sessions on reset.
- **R2 Binary Isolation:** Images, videos, and documents are validated by MIME type and size, served with `X-Content-Type-Options: nosniff`, and stored outside D1.
