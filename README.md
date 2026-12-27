# OA AI

**One AI. Unlimited Possibilities.**

OA AI is a **single unified project** (React + TypeScript + Tailwind CSS frontend + Express API backend) that deploys straight to **Vercel**, **Render/Railway**, or runs locally with one command.

## Features

- **Authentication & Sessions**: Separate Login, Register, and Forgot/Reset Password pages with **PBKDF2-SHA256** hashing, revocable **HttpOnly** cookie sessions, duplicate email prevention, and private per-user chats/search.
- **Independent Zero-API Engine**: Built-in local engine for English, Hindi & Hinglish greetings, jokes, safe math calculations, and tech FAQs — works even with zero API keys.
- **In-App API Manager (`Settings → API Configuration`)**: Add, test, and toggle OpenAI, Anthropic, or custom OpenAI-compatible endpoints (server-side **AES-256-GCM** encrypted).
- **Real-Time Chat & Tools**: Streaming replies, Markdown + syntax highlighting, Live HTML/CSS/JS Website Preview, Voice input (Speech-to-Text) + Read-Aloud (TTS), Media & Document Manager, YouTube preview cards, Model Benchmarks (V1 vs V2), and Admin Dashboard.

## Single-Project Vercel Deployment

1. Push this repository to GitHub (`.env` and `.oa_data/` are already ignored).
2. Open [vercel.com](https://vercel.com) → **Add New → Project** → Import this repository.
3. `vercel.json` is preconfigured to build the frontend (`dist/`) **and** serve all `/api/*` endpoints from `api/index.ts` inside **one single Vercel project**.
4. Add your secrets under **Vercel Project → Settings → Environment Variables**:
   - `OA_ENCRYPTION_KEY` (required: strong 32+ char random secret)
   - `OA_SESSION_SECRET` (required: strong 32+ char random secret)
   - `GEMINI_API_KEY` (optional: Gemini chat & Voice STT/TTS)
   - `OPENAI_API_KEY` (optional)
   - `ANTHROPIC_API_KEY` (optional)
   - `CUSTOM_AI_ENDPOINT` / `CUSTOM_AI_API_KEY` (optional)
5. Click **Deploy** (or **Redeploy** after adding env vars).

> **Persistence Note:** On Vercel, serverless functions use temporary `/tmp/.oa_data` storage (data resets on cold starts). For permanent cloud persistence across redeploys, host on a VPS/Render/Railway disk or connect a hosted database.

## Local Development

```bash
npm install
cp .env.example .env
npm run dev
```
