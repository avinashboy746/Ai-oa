// Session token is held strictly in JS memory as an optional fallback header;
// Primary authentication uses the server-verified HttpOnly, Secure, SameSite session cookie.
let inMemoryToken: string | null = null;

// Clean up any legacy localStorage token left from older builds
try {
  window.localStorage.removeItem('oa_auth_token');
} catch {
  // Ignore storage restrictions
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'oa-ai');
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const resp = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await resp.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!resp.ok) {
    const errMsg =
      data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (HTTP ${resp.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export function formatRecordDate(value: unknown, fallback = '—'): string {
  if (!value) return fallback;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString();
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const sec = Number((value as { seconds?: unknown }).seconds);
    if (Number.isFinite(sec) && sec > 0) return new Date(sec * 1000).toLocaleDateString();
  }
  return fallback;
}

export function timestampToMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const sec = Number((value as { seconds?: unknown }).seconds) || 0;
    const ns = Number((value as { nanoseconds?: unknown }).nanoseconds) || 0;
    return sec * 1000 + Math.floor(ns / 1e6);
  }
  return 0;
}
