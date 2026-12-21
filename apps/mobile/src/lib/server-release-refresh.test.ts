// The data cache reads the public config at launch; the first foreground
// check after it must not ask the server again within the half hour.
import { afterEach, describe, expect, it, vi } from 'vitest';

const getStoredServer = vi.fn(async () => null);
vi.mock('./server-config', () => ({ getStoredServer: () => getStoredServer(), fetchPublicConfig: vi.fn() }));

const { markServerReleaseFresh, refreshServerReleaseIfStale, resetServerReleaseRefresh } = await import(
  './server-release-refresh'
);

afterEach(() => {
  resetServerReleaseRefresh();
  getStoredServer.mockClear();
});

describe('server release refresh', () => {
  it('skips the foreground check for half an hour after the launch read', () => {
    const t0 = 1_000_000_000;
    markServerReleaseFresh(t0);
    refreshServerReleaseIfStale(t0 + 29 * 60 * 1000);
    expect(getStoredServer).not.toHaveBeenCalled();
    refreshServerReleaseIfStale(t0 + 31 * 60 * 1000);
    expect(getStoredServer).toHaveBeenCalledTimes(1);
  });

  it('asks on the first foreground when nothing was read yet', () => {
    refreshServerReleaseIfStale(1_000_000_000);
    expect(getStoredServer).toHaveBeenCalledTimes(1);
  });
});
