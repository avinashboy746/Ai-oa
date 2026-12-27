// Independent, zero-API-key local response engine for OA AI.
// Clearly labeled as a deterministic/local helper engine — NOT presented as a large language model.
// Implement `ModelInferenceAdapter` to plug in a self-hosted model (Ollama, vLLM, Qwen3 0.6B, etc.) later.

export interface EngineTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface EngineResponse {
  text: string;
  engine: 'local_knowledge' | 'local_math' | 'local_faq' | 'local_casual' | 'local_fallback';
  modelUsed: string;
}

export interface ModelInferenceAdapter {
  readonly id: string;
  readonly label: string;
  generate(prompt: string, history: EngineTurn[]): Promise<EngineResponse>;
}

interface KnowledgeEntry {
  keywords: string[];
  category: string;
  answerEn: string;
  answerHi?: string;
}

const LOCAL_KNOWLEDGE: KnowledgeEntry[] = [
  {
    keywords: ['html', 'css', 'flexbox', 'grid', 'responsive'],
    category: 'Web Development',
    answerEn:
      'For clean responsive layouts in HTML/CSS:\n\n```css\n.grid-cards {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));\n  gap: 1rem;\n}\n```\n\nUse Flexbox for 1-axis alignment (navbars, button rows) and CSS Grid for 2-axis card layouts.',
    answerHi:
      'Responsive layout ke liye CSS Grid sabse best hai — navbar aur single row ke liye Flexbox use karo, aur card grids ke liye `repeat(auto-fit, minmax(240px, 1fr))`!',
  },
  {
    keywords: ['javascript', 'async', 'await', 'promise', 'fetch'],
    category: 'JavaScript',
    answerEn:
      'Always wrap `fetch` calls with `async/await` and check `res.ok`:\n\n```js\nasync function loadData(url) {\n  const res = await fetch(url);\n  if (!res.ok) throw new Error(`HTTP ${res.status}`);\n  return res.json();\n}\n```',
  },
  {
    keywords: ['python', 'venv', 'pip', 'virtualenv', 'flask', 'fastapi'],
    category: 'Python',
    answerEn:
      'Quick Python virtual environment setup:\n\n```bash\npython3 -m venv .venv\nsource .venv/bin/activate   # Windows: .venv\\Scripts\\activate\npip install --upgrade pip\n```',
  },
  {
    keywords: ['node', 'nodejs', 'npm', 'express', 'pm2'],
    category: 'Node.js',
    answerEn:
      'To keep a Node.js app running reliably on a Linux VPS:\n\n```bash\nnpm install -g pm2\npm2 start npm --name "oa-ai" -- start\npm2 save && pm2 startup\n```',
  },
  {
    keywords: ['discord', 'discord.js', 'bot', 'slash command', 'webhook'],
    category: 'Discord.js',
    answerEn:
      'Basic Discord.js v14 bot starter (keep your token in `.env`, never hardcode it!):\n\n```js\nimport { Client, GatewayIntentBits } from "discord.js";\nconst client = new Client({ intents: [GatewayIntentBits.Guilds] });\nclient.once("ready", () => console.log(`Online as ${client.user.tag}`));\nclient.login(process.env.DISCORD_TOKEN);\n```',
    answerHi:
      'Discord.js v14 bot banate waqt token hamesha `.env` file me rakho! `GatewayIntentBits.Guilds` ke saath client ready event listen karo.',
  },
  {
    keywords: ['minecraft', 'paper', 'spigot', 'plugin', 'server.properties', 'tps', 'lag'],
    category: 'Minecraft',
    answerEn:
      'Minecraft server lag fix checklist:\n- Switch from Vanilla/Spigot to **PaperMC** for better tick performance.\n- Lower `view-distance` to `6–8` and `simulation-distance` to `4–6` in `server.properties`.\n- Allocate RAM with Aikar flags (leave 1–2 GB free for the OS).\n- Run `/spark profiler` to find laggy plugins or entities.',
    answerHi:
      'Minecraft server lag kam karne ke liye PaperMC use karo, `view-distance=6` aur `simulation-distance=4` set karo, aur `/spark profiler` se check karo kaun sa plugin slow kar raha hai!',
  },
  {
    keywords: ['vps', 'ubuntu', 'linux', 'ssh', 'ufw', 'firewall', 'nginx'],
    category: 'VPS & Linux',
    answerEn:
      'Essential VPS hardening steps on Ubuntu:\n\n```bash\nsudo apt update && sudo apt upgrade -y\nsudo ufw allow OpenSSH\nsudo ufw allow 80/tcp\nsudo ufw allow 443/tcp\nsudo ufw enable\n```\n\nUse SSH keys instead of passwords and place Nginx or Cloudflare in front of your app port.',
  },
  {
    keywords: ['dns', 'domain', 'cname', 'cloudflare', 'ssl', 'https', 'a record'],
    category: 'Domains & DNS',
    answerEn:
      'Common DNS records:\n- **A Record**: Points `@` or a subdomain to an IPv4 address.\n- **CNAME**: Points a subdomain (e.g. `www`) to another hostname.\n- **TXT**: Used for email verification (SPF/DKIM) and domain ownership.\n- Enable Cloudflare **Full (Strict)** SSL when your origin has a valid TLS certificate.',
  },
  {
    keywords: ['password', 'security', 'pbkdf2', 'hash', 'cookie', 'httponly'],
    category: 'Security',
    answerEn:
      'OA AI hashes passwords using **PBKDF2-SHA256** (100,000 iterations with a unique random salt) and manages sessions using **HttpOnly, Secure, SameSite** cookies so client scripts cannot read session tokens.',
  },
];

// Safe arithmetic expression parser (no eval / Function)
export function evaluateSafeMath(raw: string): number | null {
  const cleaned = raw
    .toLowerCase()
    .replace(/\b(what is|calculate|calc|solve|kitna hai|kitna hota hai|equals?)\b/g, ' ')
    .replace(/[=?]/g, ' ')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\^/g, '**')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned || !/^[0-9+\-*/().%]+$/.test(cleaned)) return null;
  if (!/[0-9]/.test(cleaned) || !/[+\-*/%]/.test(cleaned)) return null;

  let pos = 0;

  const peek = () => cleaned[pos];
  const consume = () => cleaned[pos++];

  const parseNumber = (): number => {
    let str = '';
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) {
      str += consume();
    }
    const n = Number(str);
    if (!Number.isFinite(n)) throw new Error('Invalid number');
    return n;
  };

  const parseFactor = (): number => {
    if (peek() === '+') {
      consume();
      return parseFactor();
    }
    if (peek() === '-') {
      consume();
      return -parseFactor();
    }
    if (peek() === '(') {
      consume();
      const val = parseExpr();
      if (peek() !== ')') throw new Error('Unmatched parenthesis');
      consume();
      return val;
    }
    return parseNumber();
  };

  const parsePower = (): number => {
    let base = parseFactor();
    while (cleaned.slice(pos, pos + 2) === '**') {
      pos += 2;
      const exp = parseFactor();
      if (Math.abs(exp) > 100) throw new Error('Exponent too large');
      base = Math.pow(base, exp);
    }
    return base;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const right = parsePower();
      if ((op === '/' || op === '%') && right === 0) throw new Error('Division by zero');
      left = op === '*' ? left * right : op === '/' ? left / right : left % right;
    }
    return left;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  try {
    const result = parseExpr();
    if (pos !== cleaned.length || !Number.isFinite(result)) return null;
    return Math.round(result * 1e10) / 1e10;
  } catch {
    return null;
  }
}

const JOKES_EN = [
  'Why do programmers prefer dark mode? Because light attracts bugs. 🐛',
  'I told my server a joke about UDP… I’m not sure if it got it. 📡',
  'Debugging is like being the detective in a crime movie where you are also the murderer. 🔍',
  'A SQL query walks into a bar, approaches two tables, and asks: "Can I join you?" 😄',
];

const JOKES_HI = [
  'Programmer ki zindagi ka sabse bada jhooth: "Bas ek line change kar raha hoon, kuch nahi tootega!" 😂',
  'Teacher: "Memory kitni hai?" Student: "Sir, exam se pehle RAM full ho jaati hai, aur exam hall me cache clear!" 😅',
  'Dost: "Bhai tera code chal kyun raha hai?" Programmer: "Mat pooch, haath jod ke chalne de!" 🤣',
  'Bug ko dhoondhte-dhoondhte raat nikal jaati hai, aur end me semicolon muskurata hua milta hai! 😉',
];

function isHindiOrHinglish(text: string): boolean {
  if (/[\u0900-\u097F]/.test(text)) return true;
  return /\b(namaste|kaise|kya|bhai|yaar|haal|hai|haan|nahi|acha|accha|tum|tera|mera|batao|karo|sunao|mazak|shukriya|dhanyavaad|kitna|chutkula|madad)\b/i.test(
    text,
  );
}

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

export class LocalKnowledgeEngine implements ModelInferenceAdapter {
  readonly id = 'oa_local_engine';
  readonly label = 'OA AI Local Engine (Zero-API Mode)';

  async generate(prompt: string, history: EngineTurn[] = []): Promise<EngineResponse> {
    const clean = prompt.trim();
    const lower = clean.toLowerCase();
    const hi = isHindiOrHinglish(clean);
    const seed = clean.length + history.length * 7;

    // 1. Safe Math Calculator
    const mathValue = evaluateSafeMath(clean);
    if (mathValue !== null) {
      return {
        text: hi
          ? `🧮 **Answer:** \`${mathValue}\`\n\nAur koi calculation chahiye to seedha likh do!`
          : `🧮 **Result:** \`${mathValue}\`\n\n*(Computed locally by the OA AI calculator engine.)*`,
        engine: 'local_math',
        modelUsed: this.id,
      };
    }

    // 2. Greetings
    if (/^(hi+|hlo|hello+|hey+|yo+|namaste|hola|good\s*(morning|afternoon|evening)|kya\s*haal|kaise\s*ho)\b/i.test(lower)) {
      const reply = hi
        ? pick(
            [
              'Arre namaste bhai! ✨ Main OA AI hoon — chai piyo ya sawaal pucho, dono me full speed hoon! Kya help karoon?',
              'Heyy! Badhiya hoon bilkul server uptime 99.9% jaisa 😄 Batao aaj kya banana ya fix karna hai?',
              'Namaste! Coding, math, Minecraft, Discord ya bas ek joke — bolo kya chahiye? 🚀',
            ],
            seed,
          )
        : pick(
            [
              'Hey! Welcome back to OA AI ✨ Ready to help with coding, quick math, troubleshooting, or a good laugh. What are we building today?',
              'Hello! Uptime is 100%, coffee is virtual, and I am ready to roll 😄 What can I help you with?',
              'Hi there! Ask me about HTML/JS, Python, Discord bots, Minecraft, VPS/Linux, math, or tell me to crack a joke!',
            ],
            seed,
          );
      return { text: reply, engine: 'local_casual', modelUsed: this.id };
    }

    // 3. Jokes / Fun
    if (/\b(joke|funny|mazak|chutkula|hasao|laugh|comedy)\b/i.test(lower)) {
      return {
        text: hi ? pick(JOKES_HI, seed) : pick(JOKES_EN, seed),
        engine: 'local_casual',
        modelUsed: this.id,
      };
    }

    // 4. Thanks / Bye
    if (/\b(thanks|thank you|thx|shukriya|dhanyavaad)\b/i.test(lower)) {
      return {
        text: hi
          ? 'Arre koi baat nahi bhai! Jab bhi zaroorat ho, bas ping kar dena! 😊'
          : 'Anytime! Let me know whenever you need help next. ✨',
        engine: 'local_casual',
        modelUsed: this.id,
      };
    }

    // 5. Who are you / engine honesty
    if (/\b(who are you|what are you|kaun ho|tumhara naam|your name)\b/i.test(lower)) {
      return {
        text: hi
          ? 'Main **OA AI** hoon — aapka apna AI workspace! Jab external API key ya self-hosted LLM connect nahi hota, tab main built-in **Local Knowledge Engine** se fast greetings, math, FAQ aur tech tips deta hoon.'
          : 'I am **OA AI**. Right now this reply came from the built-in **Local Knowledge Engine** (zero external API keys required) for greetings, math, FAQs, and developer tips. Connect a self-hosted model or optional API key in **Settings → API Configuration** anytime for full open-ended LLM responses.',
        engine: 'local_faq',
        modelUsed: this.id,
      };
    }

    // 6. Local Knowledge Base lookup
    let bestEntry: KnowledgeEntry | null = null;
    let bestScore = 0;
    for (const entry of LOCAL_KNOWLEDGE) {
      let score = 0;
      for (const kw of entry.keywords) {
        if (lower.includes(kw)) score += kw.length > 4 ? 2 : 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestEntry = entry;
      }
    }

    if (bestEntry && bestScore > 0) {
      const body = hi && bestEntry.answerHi ? `${bestEntry.answerHi}\n\n${bestEntry.answerEn}` : bestEntry.answerEn;
      return {
        text: `### ${bestEntry.category}\n\n${body}`,
        engine: 'local_knowledge',
        modelUsed: this.id,
      };
    }

    // 7. Honest context-aware fallback
    const lastUserTurn = [...history].reverse().find((t) => t.role === 'user')?.content;
    const contextNote = lastUserTurn && lastUserTurn !== clean
      ? hi
        ? `\n\n*(Pichla topic: "${lastUserTurn.slice(0, 60)}")*`
        : `\n\n*(Previous context: "${lastUserTurn.slice(0, 60)}")*`
      : '';

    return {
      text: hi
        ? `Main abhi **OA AI Local Engine** (zero-API mode) pe chal raha hoon — ye ek lightweight rule-based & knowledge helper hai, full LLM nahi.\n\nAap mujhse try kar sakte ho:\n- **Math:** \`(45 * 12) + 80\`\n- **Tech FAQ:** HTML/CSS, JavaScript, Python, Node.js, Discord.js, Minecraft, VPS/Linux, DNS\n- **Fun:** \`koi joke sunao\`\n\nDeep coding ya open-ended answers ke liye **Settings → API Configuration** se apna AI provider ya self-hosted model connect karein.${contextNote}`
        : `I'm currently responding via the **OA AI Local Engine** (zero-API mode), which is a lightweight local helper—not a full language model.\n\nI can help right now with:\n- **Math:** e.g. \`(45 * 12) + 80\`\n- **Tech FAQs:** HTML/CSS, JavaScript, Python, Node.js, Discord.js, Minecraft, VPS/Linux, DNS\n- **Casual & Jokes:** greetings or *"tell me a joke"*\n\nFor advanced coding and open-ended reasoning, configure a self-hosted model endpoint or optional API key in **Settings → API Configuration**.${contextNote}`,
      engine: 'local_fallback',
      modelUsed: this.id,
    };
  }
}

export const defaultLocalEngine: ModelInferenceAdapter = new LocalKnowledgeEngine();
