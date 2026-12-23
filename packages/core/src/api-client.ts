// How the apps call their own Rooftap server, in one place (HOUP-864,
// gateway audit). Each app gives the client its server address and the
// signed-in person's token; every call then gets the same headers, a timeout
// and the same errors. The phone's client is apps/mobile/src/lib/api-client.ts;
// apps/web api-calls.test.ts fails a hand-built signed-in request elsewhere.

import { watchedFetch } from './data/reach';

/** Where the server is ("" for the page's own origin) and who is calling; either may be missing (no server picked, signed out). */
export interface ApiClientSource {
  origin(): Promise<string | null> | string | null;
  token(): Promise<string | null | undefined> | string | null | undefined;
}

export interface ApiFetchOptions {
  /** Abort after this long; null for none (a stream with its own limit). Default 30 s. */
  timeoutMs?: number | null;
}

export const API_DEFAULT_TIMEOUT_MS = 30_000;
/** For a route that calls an AI model: the server allows it 60 s (`maxDuration`), so the app waits a little longer. */
export const AI_TIMEOUT_MS = 70_000;

/** The server said no: `status` is its HTTP status, the message its `error` when it sent one. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClient {
  /** The raw response for `path` ("/api/..."), signed in, JSON by default. Throws when no server is set or the call times out. */
  fetch(path: string, init?: RequestInit, options?: ApiFetchOptions): Promise<Response>;
  /** The JSON answer, or an ApiError with the server's message on a non-2xx answer. */
  json<T>(path: string, init?: RequestInit, options?: ApiFetchOptions): Promise<T>;
}

export function createApiClient(source: ApiClientSource, rawFetch?: typeof fetch): ApiClient {
  const fetchImpl = watchedFetch(rawFetch);
  async function call(path: string, init: RequestInit = {}, { timeoutMs = API_DEFAULT_TIMEOUT_MS }: ApiFetchOptions = {}) {
    const origin = await source.origin();
    // An empty origin is the web app calling its own server (same origin, cookie session).
    if (origin == null) throw new Error('No server configured.');
    const token = await source.token();
    const headers = new Headers(init.headers);
    const isForm = typeof FormData !== 'undefined' && init.body instanceof FormData;
    if (!isForm && init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
    if (init.signal || timeoutMs == null) return fetchImpl(`${origin}${path}`, { ...init, headers });
    // AbortController and a timer, not AbortSignal.timeout, which React Native's AbortSignal lacks.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(`${origin}${path}`, { ...init, headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    fetch: call,
    async json<T>(path: string, init?: RequestInit, options?: ApiFetchOptions) {
      const res = await call(path, init, options);
      const body = (await res.json().catch(() => ({}))) as { error?: unknown };
      if (!res.ok) throw new ApiError(typeof body.error === 'string' ? body.error : `Request failed (${res.status})`, res.status);
      return body as T;
    },
  };
}
