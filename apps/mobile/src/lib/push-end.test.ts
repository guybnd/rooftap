// Ending pushes on this phone at a sign-out, and after someone else (HOUP-1086).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const kept = new Map<string, string>();
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('@/lib/platform/notifications', () => ({ Notifications: {} }));
vi.mock('@/lib/platform/constants', () => ({ Constants: {} }));
vi.mock('@/lib/device/secure-store', () => ({
  SecureStore: {
    getItemAsync: async (k: string) => kept.get(k) ?? null,
    setItemAsync: async (k: string, v: string) => void kept.set(k, v),
    deleteItemAsync: async (k: string) => void kept.delete(k),
  },
}));
const fetch = vi.fn();
vi.mock('@/lib/api-client', () => ({ api: { fetch: (...a: unknown[]) => fetch(...a) } }));

const calls = () => fetch.mock.calls.map(([path, init]) => `${(init as RequestInit).method} ${String(path)}`);

describe('endPush', () => {
  beforeEach(() => {
    kept.clear();
    fetch.mockReset().mockResolvedValue({ ok: true });
  });

  it('does nothing on a phone with no token', async () => {
    const { endPush } = await import('./push-registration');
    expect(await endPush()).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('removes this person\'s token from the server, then from the phone', async () => {
    const { TOKEN_KEY, endPush } = await import('./push-registration');
    kept.set(TOKEN_KEY, 'ExponentPushToken[x]');
    expect(await endPush()).toBe(true);
    expect(calls()).toEqual(['DELETE /api/push/device-token']);
    expect(kept.has(TOKEN_KEY)).toBe(false);
  });

  it('takes someone else\'s token over first: the server deletes only a person\'s own', async () => {
    const { TOKEN_KEY, endPush } = await import('./push-registration');
    kept.set(TOKEN_KEY, 'ExponentPushToken[x]');
    await endPush(true);
    expect(calls()).toEqual(['POST /api/push/device-token', 'DELETE /api/push/device-token']);
  });

  it('keeps the token when the server could not be told, to try again', async () => {
    const { TOKEN_KEY, endPush } = await import('./push-registration');
    kept.set(TOKEN_KEY, 'ExponentPushToken[x]');
    fetch.mockResolvedValue({ ok: false, status: 503 });
    await expect(endPush()).rejects.toThrow('503');
    expect(kept.has(TOKEN_KEY)).toBe(true);
  });
});
