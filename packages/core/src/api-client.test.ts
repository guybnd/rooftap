import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './api-client';

function client(over: { origin?: string | null; token?: string | null } = {}) {
  const fetchImpl = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
  const api = createApiClient(
    { origin: () => ('origin' in over ? over.origin! : 'https://home.example'), token: () => ('token' in over ? over.token : 'tok') },
    fetchImpl as unknown as typeof fetch,
  );
  return { api, fetchImpl };
}

describe('createApiClient', () => {
  it('signs the call, sends JSON and sets a timeout', async () => {
    const { api, fetchImpl } = client();
    await api.fetch('/api/x', { method: 'POST', body: '{}' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://home.example/api/x');
    const headers = new Headers(init!.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init!.signal).toBeInstanceOf(AbortSignal);
  });

  it('leaves the token off when signed out and keeps a caller signal', async () => {
    const { api, fetchImpl } = client({ token: null });
    const signal = new AbortController().signal;
    await api.fetch('/api/x', { signal });
    const [, init] = fetchImpl.mock.calls[0];
    expect(new Headers(init!.headers).has('Authorization')).toBe(false);
    expect(init!.signal).toBe(signal);
  });

  it('throws with no server', async () => {
    const { api } = client({ origin: null });
    await expect(api.fetch('/api/x')).rejects.toThrow('No server configured.');
  });

  it("answers JSON, or an ApiError with the server's message", async () => {
    const { api } = client();
    await expect(api.json('/api/x')).resolves.toEqual({ ok: 1 });
    const failing = createApiClient(
      { origin: () => 'https://h', token: () => null },
      (async () => new Response(JSON.stringify({ error: 'Nope' }), { status: 403 })) as unknown as typeof fetch,
    );
    const err = await failing.json('/api/x').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ message: 'Nope', status: 403 });
  });
});
