import { beforeEach, describe, expect, it, vi } from 'vitest';

const getStoredServer = vi.fn();
const hasStoredSession = vi.fn();
const getSupabaseClient = vi.fn();
vi.mock('./server-config', () => ({ getStoredServer: () => getStoredServer() }));
vi.mock('./supabase-client', () => ({
  getSupabaseClient: (c: unknown) => getSupabaseClient(c),
  hasStoredSession: (c: unknown) => hasStoredSession(c),
}));

const server = { origin: 'https://example.test', isOfficial: true, config: { supabaseUrl: 'https://db.example.test' } };

describe('boot gate', () => {
  beforeEach(() => {
    vi.resetModules();
    getStoredServer.mockReset().mockResolvedValue(server);
    hasStoredSession.mockReset().mockResolvedValue(true);
    getSupabaseClient.mockReset();
  });

  it('starts the reads early and hands the same answer to the gate once', async () => {
    const { prefetchBootGate, takeBootGate } = await import('./boot-gate');
    prefetchBootGate();
    prefetchBootGate();
    expect(getStoredServer).toHaveBeenCalledTimes(1);
    await expect(takeBootGate()).resolves.toEqual({ server, signedIn: true });
    expect(getSupabaseClient).toHaveBeenCalledWith(server.config);
    expect(hasStoredSession).toHaveBeenCalledTimes(1);
    // A later gate (after a sign-out) reads afresh.
    hasStoredSession.mockResolvedValue(false);
    await expect(takeBootGate()).resolves.toEqual({ server, signedIn: false });
    expect(hasStoredSession).toHaveBeenCalledTimes(2);
  });

  it('answers no server without reading the session', async () => {
    getStoredServer.mockResolvedValue(null);
    const { prefetchBootGate, takeBootGate } = await import('./boot-gate');
    prefetchBootGate();
    await expect(takeBootGate()).resolves.toEqual({ server: null, signedIn: false });
    expect(hasStoredSession).not.toHaveBeenCalled();
  });

  it('reads again when the early read failed', async () => {
    getStoredServer.mockRejectedValueOnce(new Error('keystore'));
    const { prefetchBootGate, takeBootGate } = await import('./boot-gate');
    prefetchBootGate();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    await expect(takeBootGate()).resolves.toEqual({ server, signedIn: true });
  });

  it('drops an early answer nobody took', async () => {
    vi.useFakeTimers();
    try {
      const { prefetchBootGate, takeBootGate, BOOT_GATE_KEEP_MS } = await import('./boot-gate');
      prefetchBootGate();
      await vi.advanceTimersByTimeAsync(BOOT_GATE_KEEP_MS + 1);
      hasStoredSession.mockResolvedValue(false);
      await expect(takeBootGate()).resolves.toEqual({ server, signedIn: false });
    } finally {
      vi.useRealTimers();
    }
  });
});
