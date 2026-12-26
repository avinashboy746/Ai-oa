import crypto from 'node:crypto';

export interface ValidatedDatasetResult {
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  rejectedRows: number;
  domainCounts: Record<string, number>;
  cleanedJsonl: string;
}

const DOMAIN_KEYWORDS: Record<string, string[]> = {
  minecraft: ['minecraft', 'spigot', 'paper', 'fabric', 'redstone', 'plugin', 'bukkit', 'tps'],
  discord_js: ['discord.js', 'discord bot', 'slash command', 'interactioncreate', 'embedbuilder', 'webhook'],
  vps_linux: ['vps', 'ubuntu', 'debian', 'nginx', 'systemd', 'ssh', 'docker', 'ufw', 'linux', 'pm2'],
  dns_domains: ['dns', 'cname', 'nameserver', 'cloudflare', 'domain', 'a record', 'txt record', 'ssl'],
  html_css_js: ['<html', 'css', 'flexbox', 'javascript', 'dom', 'fetch(', 'tailwind', 'responsive'],
  python: ['python', 'def ', 'pip ', 'fastapi', 'flask', 'django', 'pandas'],
  nodejs: ['node.js', 'nodejs', 'express', 'npm ', 'package.json', 'typescript'],
  troubleshooting: ['error', 'exception', 'crash', 'fix', 'debug', 'traceback', 'timeout', '502', '404'],
  funny: ['joke', 'funny', 'meme', 'laugh', 'roast', 'comedy', 'mazaak'],
};

const HINGLISH_REGEX = /\b(kya|kaise|bhai|nahi|hai|mein|aap|karo|batao|samjhao|mera|tera|aur|kyun|yaar)\b/i;

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

function classifyDomain(text: string): string {
  if (/[\u0900-\u097F]/.test(text) || HINGLISH_REGEX.test(text)) return 'hindi';
  const lower = text.toLowerCase();
  for (const [domain, words] of Object.entries(DOMAIN_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) return domain;
  }
  return 'general_english';
}

function toMessages(raw: Record<string, unknown>): Array<{ role: string; content: string }> | null {
  if (Array.isArray(raw.messages) && raw.messages.length >= 2) {
    const msgs: Array<{ role: string; content: string }> = [];
    for (const item of raw.messages) {
      if (!item || typeof item !== 'object') return null;
      const role = String((item as Record<string, unknown>).role ?? '').trim().toLowerCase();
      const content = String((item as Record<string, unknown>).content ?? '').trim();
      if (!['system', 'user', 'assistant'].includes(role) || !content) return null;
      msgs.push({ role, content });
    }
    if (!msgs.some((m) => m.role === 'user') || !msgs.some((m) => m.role === 'assistant')) {
      return null;
    }
    return msgs;
  }

  const instruction = String(raw.instruction ?? raw.prompt ?? '').trim();
  const extraInput = String(raw.input ?? '').trim();
  const output = String(raw.output ?? raw.completion ?? raw.response ?? '').trim();
  if (instruction && output) {
    const userContent = extraInput ? `${instruction}\n\n${extraInput}` : instruction;
    return [
      { role: 'user', content: userContent },
      { role: 'assistant', content: output },
    ];
  }
  return null;
}

export function validateAndCleanJsonl(rawJsonl: string, minChars = 8): ValidatedDatasetResult {
  const lines = rawJsonl.split(/\r?\n/);
  const seen = new Set<string>();
  const cleanedLines: string[] = [];
  const domainCounts: Record<string, number> = {};

  let totalRows = 0;
  let validRows = 0;
  let duplicateRows = 0;
  let rejectedRows = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    totalRows += 1;

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      rejectedRows += 1;
      continue;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      rejectedRows += 1;
      continue;
    }

    const record = parsed as Record<string, unknown>;
    const msgs = toMessages(record);
    if (!msgs) {
      rejectedRows += 1;
      continue;
    }

    const assistantChars = msgs
      .filter((m) => m.role === 'assistant')
      .reduce((sum, m) => sum + m.content.length, 0);
    if (assistantChars < minChars) {
      rejectedRows += 1;
      continue;
    }

    const canonical = msgs.map((m) => `${m.role}:${normalize(m.content)}`).join('||');
    const hash = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
    if (seen.has(hash)) {
      duplicateRows += 1;
      continue;
    }
    seen.add(hash);

    const combined = msgs.map((m) => m.content).join(' ');
    const domain =
      typeof record.domain === 'string' && record.domain.trim()
        ? record.domain.trim().slice(0, 40)
        : classifyDomain(combined);

    domainCounts[domain] = (domainCounts[domain] || 0) + 1;
    cleanedLines.push(JSON.stringify({ messages: msgs, domain }));
    validRows += 1;
  }

  return {
    totalRows,
    validRows,
    duplicateRows,
    rejectedRows,
    domainCounts,
    cleanedJsonl: cleanedLines.join('\n'),
  };
}
