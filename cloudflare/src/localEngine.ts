// Cloudflare Workers compatible independent local response engine (zero API keys required).
// Implement `ModelInferenceAdapter` to plug in a self-hosted LLM (Ollama, vLLM, Workers AI, etc.).

export interface EngineTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface EngineKnowledgeDoc {
  title: string;
  category: string;
  keywords: string;
  content: string;
  content_hi?: string;
}

export interface EngineResponse {
  text: string;
  engine: 'local_knowledge' | 'local_math' | 'local_faq' | 'local_casual' | 'local_fallback';
  modelUsed: string;
}

export interface ModelInferenceAdapter {
  readonly id: string;
  readonly label: string;
  generate(
    prompt: string,
    history: EngineTurn[],
    knowledgeDocs?: EngineKnowledgeDoc[],
  ): Promise<EngineResponse>;
}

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
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) str += consume();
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
  'A SQL query walks into a bar, approaches two tables, and asks: "Can I join you?" 😄',
];

const JOKES_HI = [
  'Programmer ka sabse bada jhooth: "Bas ek line change kar raha hoon, kuch nahi tootega!" 😂',
  'Bug ko dhoondhte-dhoondhte raat nikal jaati hai, aur end me semicolon muskurata hua milta hai! 😉',
  'Dost: "Code chal kyun raha hai?" Programmer: "Mat pooch, haath jod ke chalne de!" 🤣',
];

function isHindiOrHinglish(text: string): boolean {
  if (/[\u0900-\u097F]/.test(text)) return true;
  return /\b(namaste|kaise|kya|bhai|yaar|haal|hai|haan|nahi|accha|tum|tera|mera|batao|karo|sunao|mazak|shukriya|kitna|chutkula|madad)\b/i.test(
    text,
  );
}

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

export class WorkersLocalEngine implements ModelInferenceAdapter {
  readonly id = 'oa_local_engine';
  readonly label = 'OA AI Local Engine (Zero-API Mode)';

  async generate(
    prompt: string,
    history: EngineTurn[] = [],
    knowledgeDocs: EngineKnowledgeDoc[] = [],
  ): Promise<EngineResponse> {
    const clean = prompt.trim();
    const lower = clean.toLowerCase();
    const hi = isHindiOrHinglish(clean);
    const seed = clean.length + history.length * 7;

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

    if (/^(hi+|hlo|hello+|hey+|yo+|namaste|hola|good\s*(morning|afternoon|evening)|kya\s*haal|kaise\s*ho)\b/i.test(lower)) {
      return {
        text: hi
          ? pick(
              [
                'Arre namaste bhai! ✨ Main OA AI hoon — coding, math, FAQ ya ek joke, bolo kya chahiye?',
                'Heyy! Full speed uptime 99.9% jaisa 😄 Batao aaj kya banana ya fix karna hai?',
              ],
              seed,
            )
          : pick(
              [
                'Hey! Welcome back to OA AI ✨ Ready for quick math, FAQs, troubleshooting, or a joke.',
                'Hello! What are we building or fixing today?',
              ],
              seed,
            ),
        engine: 'local_casual',
        modelUsed: this.id,
      };
    }

    if (/\b(joke|funny|mazak|chutkula|hasao|laugh|comedy)\b/i.test(lower)) {
      return {
        text: hi ? pick(JOKES_HI, seed) : pick(JOKES_EN, seed),
        engine: 'local_casual',
        modelUsed: this.id,
      };
    }

    if (/\b(thanks|thank you|thx|shukriya|dhanyavaad)\b/i.test(lower)) {
      return {
        text: hi
          ? 'Koi baat nahi bhai! Jab bhi zaroorat ho ping kar dena! 😊'
          : 'Anytime! Let me know whenever you need help next. ✨',
        engine: 'local_casual',
        modelUsed: this.id,
      };
    }

    if (/\b(who are you|what are you|kaun ho|tumhara naam|your name)\b/i.test(lower)) {
      return {
        text: hi
          ? 'Main **OA AI** hoon! Abhi built-in **Local Knowledge Engine** pe chal raha hoon — zero API keys ke saath fast math, greetings, FAQ aur tips deta hoon.'
          : 'I am **OA AI**. This reply came from the built-in **Local Knowledge Engine** (zero external API keys). Connect an optional provider or self-hosted model in **Settings → API Configuration** for full open-ended LLM answers.',
        engine: 'local_faq',
        modelUsed: this.id,
      };
    }

    let bestDoc: EngineKnowledgeDoc | null = null;
    let bestScore = 0;
    for (const doc of knowledgeDocs) {
      const kws = doc.keywords
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      let score = 0;
      for (const kw of kws) {
        if (lower.includes(kw)) score += kw.length > 4 ? 2 : 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestDoc = doc;
      }
    }

    if (bestDoc && bestScore > 0) {
      const body = hi && bestDoc.content_hi ? `${bestDoc.content_hi}\n\n${bestDoc.content}` : bestDoc.content;
      return {
        text: `### ${bestDoc.category} — ${bestDoc.title}\n\n${body}`,
        engine: 'local_knowledge',
        modelUsed: this.id,
      };
    }

    const lastUserTurn = [...history].reverse().find((t) => t.role === 'user')?.content;
    const contextNote = lastUserTurn && lastUserTurn !== clean
      ? hi
        ? `\n\n*(Pichla topic: "${lastUserTurn.slice(0, 60)}")*`
        : `\n\n*(Previous context: "${lastUserTurn.slice(0, 60)}")*`
      : '';

    return {
      text: hi
        ? `Main abhi **OA AI Local Engine** (zero-API mode) pe chal raha hoon — ye ek lightweight rule-based & knowledge helper hai, full LLM nahi.\n\nTry karo:\n- **Math:** \`(45 * 12) + 80\`\n- **FAQ:** HTML/CSS, Minecraft, Discord.js, Security\n- **Fun:** \`koi joke sunao\`\n\nDeep answers ke liye **Settings → API Configuration** se provider connect karein.${contextNote}`
        : `I'm responding via the **OA AI Local Engine** (zero-API mode), a lightweight local helper—not a full language model.\n\nTry:\n- **Math:** \`(45 * 12) + 80\`\n- **FAQs:** HTML/CSS, Minecraft, Discord.js, Security\n- **Fun:** *"tell me a joke"*\n\nFor open-ended reasoning, configure a self-hosted model or optional API key in **Settings → API Configuration**.${contextNote}`,
      engine: 'local_fallback',
      modelUsed: this.id,
    };
  }
}

export const defaultWorkersEngine: ModelInferenceAdapter = new WorkersLocalEngine();
