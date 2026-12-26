# OA AI

**One AI. Unlimited Possibilities.**

OA AI is a full-stack AI SaaS platform featuring:
- **OA AI V1** (fast everyday intelligence, Minecraft, Discord, general help)
- **OA AI V2** (advanced reasoning, full-stack coding, debugging, website building)
- **Sandboxed Live Website Preview** (`<iframe sandbox="allow-scripts">` with Desktop, Tablet, and Mobile viewports, refresh, copy, and HTML export)
- **Multi-Provider AI Backend** (Google Gemini Interactions API, OpenAI API, Anthropic API, and custom OpenAI-compatible endpoints with automatic fallback)
- **Authentication & Profiles** (Google Sign-In, Email/Password with reset & verification, Discord OAuth2 linking, custom avatar or initials fallback, usage stats)
- **Tools & Plugin Center** (10 administrator-approved tools + built-in local JSON Formatter)
- **Free & Premium Subscriptions** (admin-controlled daily limits, V2 gating, transparent upgrade flow)
- **Admin Dashboard** (provider status, model routing, user ban/unban, plan limits, plugin approval, maintenance mode, announcements, and audit logs)
- **Installable PWA** (valid manifest, service worker, offline fallback, PNG icons, and in-app install prompt)

## Environment Variables

Configure these strictly in your server environment (or AI Studio **Settings > Secrets** / **Vercel Environment Variables**). Never commit real keys to GitHub.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-side Google Gemini API key (automatically injected in AI Studio). |
| `APP_URL` | Hosted base URL used to build OAuth redirect URIs (automatically injected in AI Studio). |
| `OPENAI_API_KEY` | Optional OpenAI API key for OpenAI provider adapter or fallback. |
| `ANTHROPIC_API_KEY` | Optional Anthropic API key for Claude adapter. |
| `CUSTOM_AI_ENDPOINT` | Optional HTTPS OpenAI-compatible endpoint URL (private/loopback IPs are blocked). |
| `CUSTOM_AI_API_KEY` | Optional API key for the custom endpoint. |
| `DISCORD_CLIENT_ID` | Discord OAuth2 application client ID. |
| `DISCORD_CLIENT_SECRET` | Discord OAuth2 application client secret. |
| `STRIPE_SECRET_KEY` | Optional future billing integration key. |
| `STRIPE_WEBHOOK_SECRET` | Optional future billing webhook verification secret. |

## GitHub → Vercel Deployment

1. Push the repository to GitHub (`.env` and secrets are excluded by `.gitignore`).
2. Import the repository into Vercel.
3. Configure the environment variables listed above inside **Vercel Project Settings → Environment Variables**.
4. For the database:
   - Default runtime uses **Firebase Firestore** configured via `firebase-applet-config.json` and hardened `firestore.rules`.
   - Deploy rules with `firebase deploy --only firestore:rules`.
5. Register your production Discord OAuth2 redirect URL (`https://<your-domain>/auth/callback`) inside the Discord Developer Portal.
6. Set your build command to `npm run build` and deploy.

## Security Notes

- All AI API keys and OAuth client secrets live exclusively in server-side environment variables.
- Untrusted generated HTML/CSS/JS runs inside an isolated `sandbox="allow-scripts"` iframe without `allow-same-origin`.
- Sliding-window rate limiting, 2 MB JSON request caps, strict Origin checks on cookie mutations, and SSRF host validation are enabled on the backend.
- Firestore security rules isolate user PII, prevent privilege escalation (`role`, `plan`, `status`), enforce parent ownership on messages, and require `request.time` timestamp validation. Review and customize rules before scaling broadly.
