// Session token is held strictly in JS memory as an optional fallback header;
// Primary authentication uses the server-verified HttpOnly, Secure, SameSite session cookie.
let inMemoryToken: string | null = null;

// Clean up any legacy localStorage token left from older builds
try {
  window.localStorage.removeItem('oa_auth_token');
} catch {
  // Ignore storage restrictions
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(
    message: string,
    options: { status?: number; isNetworkError?: boolean; isTimeout?: boolean } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status ?? 0;
    this.isNetworkError = Boolean(options.isNetworkError);
    this.isTimeout = Boolean(options.isTimeout);
  }
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function friendlyHttpError(status: number, fallbackText?: string): string {
  if (fallbackText && fallbackText.trim()) {
    const trimmed = fallbackText.trim();
    const looksLikeHtml = /<!doctype|<html|<head|<body/i.test(trimmed);
    if (!looksLikeHtml && trimmed.length <= 260) {
      return trimmed;
    }
  }
  switch (status) {
    case 400:
      return 'Invalid request. Please check your input and try again.';
    case 401:
      return 'Your session expired or your credentials are incorrect. Please sign in again.';
    case 403:
      return 'You do not have permission to perform this action.';
    case 404:
      return 'The requested item was not found.';
    case 409:
      return 'This account or record already exists.';
    case 413:
      return 'Your request or file is too large. Please try a smaller input.';
    case 429:
      return 'Too many requests right now. Please wait a few seconds and try again.';
    case 502:
    case 503:
      return 'The server is temporarily unavailable. Please try again in a moment.';
    case 504:
      return 'The server took too long to respond (timeout). Please try again.';
    default:
      if (status >= 500) {
        return `Server error (HTTP ${status}). Please try again shortly.`;
      }
      return `Request failed (HTTP ${status}).`;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 30000, signal: externalSignal, ...fetchOptions } = options;

  const headers = new Headers(fetchOptions.headers);
  headers.set('X-Requested-With', 'oa-ai');
  if (
    fetchOptions.body &&
    !(fetchOptions.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer =
    timeoutMs > 0
      ? window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const resp = await fetch(path, {
      ...fetchOptions,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });

    const text = await resp.text();
    let data: unknown = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: friendlyHttpError(resp.status, text) };
      }
    }

    if (!resp.ok) {
      const serverErr =
        data &&
        typeof data === 'object' &&
        'error' in data &&
        typeof (data as { error?: unknown }).error === 'string'
          ? (data as { error: string }).error
          : undefined;
      throw new ApiError(friendlyHttpError(resp.status, serverErr), { status: resp.status });
    }

    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (timedOut) {
      throw new ApiError('Request timed out. Please check your connection and try again.', {
        isTimeout: true,
      });
    }
    if ((err as { name?: string })?.name === 'AbortError') {
      throw err;
    }
    throw new ApiError('Network connection lost. Please check your internet and try again.', {
      isNetworkError: true,
    });
  } finally {
    if (timer !== null) window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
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
