-- OA AI – Ultimate Edition
-- Default non-sensitive seed data (ZERO hardcoded passwords or API keys!)
-- Create the first administrator via POST /api/auth/register + wrangler d1 execute:
--   UPDATE users SET role='admin', plan='premium' WHERE email='you@example.com';

INSERT OR IGNORE INTO plans (id, name, monthly_price, daily_message_limit, allow_v2, updated_at)
VALUES
  ('free', 'Free', 0, 50, 0, datetime('now')),
  ('premium', 'Premium', 9, 1000, 1, datetime('now'));

INSERT OR IGNORE INTO model_configs (id, display_name, provider, model_name, fallback_provider, thinking_level, system_prompt, enabled, updated_at)
VALUES
  ('OA_AI_V1', 'OA AI V1', 'oa_local_engine', 'oa-local-v1', 'none', 'minimal', 'You are OA AI V1, a helpful and concise assistant.', 1, datetime('now')),
  ('OA_AI_V2', 'OA AI V2', 'oa_local_engine', 'oa-local-v2', 'none', 'low', 'You are OA AI V2, an advanced coding and reasoning assistant.', 1, datetime('now'));

INSERT OR IGNORE INTO settings (key, value, updated_at)
VALUES
  ('maintenanceMode', 'false', datetime('now')),
  ('allowSignups', 'true', datetime('now')),
  ('announcementActive', 'false', datetime('now')),
  ('announcementText', '', datetime('now')),
  ('defaultPlan', 'free', datetime('now'));

INSERT OR IGNORE INTO knowledge_docs (id, title, category, keywords, content, content_hi, enabled, updated_at)
VALUES
  (
    'kb_web_css',
    'Responsive HTML & CSS Grid',
    'Web Development',
    'html,css,flexbox,grid,responsive,layout',
    'Use CSS Grid for 2-axis card layouts (`grid-template-columns: repeat(auto-fit, minmax(240px, 1fr))`) and Flexbox for 1-axis navbars and button rows.',
    'Responsive layout ke liye CSS Grid use karo card grids ke liye aur Flexbox navbars/button rows ke liye!',
    1,
    datetime('now')
  ),
  (
    'kb_minecraft',
    'Minecraft Server Lag Fixes',
    'Minecraft',
    'minecraft,paper,spigot,plugin,tps,lag,server.properties',
    'Switch to **PaperMC**, set `view-distance=6` and `simulation-distance=4` in `server.properties`, use Aikar flags for JVM RAM, and profile plugins with `/spark profiler`.',
    'Minecraft server lag kam karne ke liye PaperMC use karo, `view-distance=6` set karo aur `/spark profiler` run karo!',
    1,
    datetime('now')
  ),
  (
    'kb_discord',
    'Discord.js v14 Starter',
    'Discord.js',
    'discord,discord.js,bot,slash command,webhook',
    'Keep your bot token strictly in environment variables (`process.env.DISCORD_TOKEN`), initialize `Client` with `GatewayIntentBits.Guilds`, and register slash commands via the Discord REST API.',
    'Discord.js bot token hamesha `.env` me rakho, code me kabhi hardcode mat karo!',
    1,
    datetime('now')
  ),
  (
    'kb_security',
    'OA AI Authentication Security',
    'Security',
    'password,security,pbkdf2,hash,cookie,httponly,session',
    'OA AI hashes passwords with **PBKDF2-SHA256** (100,000 iterations + per-user random salt) and manages revocable sessions using **HttpOnly, Secure, SameSite** cookies.',
    'OA AI passwords ko **PBKDF2-SHA256** (100,000 iterations + random salt) se hash karta hai aur **HttpOnly** cookie sessions use karta hai!',
    1,
    datetime('now')
  );
