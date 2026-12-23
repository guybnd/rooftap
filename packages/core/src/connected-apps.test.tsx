// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { connectedAppMeta, useConnectedApps, type ConnectedApp } from './connected-apps';
import { clearServerReadsForTests } from './data/use-server-read';

const app = (over: Partial<ConnectedApp> = {}): ConnectedApp => ({ id: 'a', clientName: 'Duet', createdAt: new Date().toISOString(), lastUsedAt: null, access: 'files', ...over });

function server(apps: ConnectedApp[], refuse = false) {
  const calls: string[] = [];
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${path}`);
    if (method === 'GET') return Response.json({ connections: apps });
    if (refuse) return Response.json({ error: 'no' }, { status: 500 });
    if (method === 'PATCH') {
      const { id, access } = JSON.parse(String(init?.body));
      apps = apps.map((a) => (a.id === id ? { ...a, access } : a));
    } else apps = apps.filter((a) => !path.endsWith(`id=${a.id}`));
    return Response.json({ ok: true });
  });
  return { api: { fetch }, calls };
}

afterEach(() => {
  cleanup();
  clearServerReadsForTests();
});

describe('useConnectedApps', () => {
  it('changes one app to the level tapped', async () => {
    const { api, calls } = server([app(), app({ id: 'b', access: 'full' })]);
    const { result } = renderHook(() => useConnectedApps(api));
    await waitFor(() => expect(result.current.apps).toHaveLength(2));
    await act(() => result.current.setAccess('a', 'read'));
    expect(result.current.apps.map((a) => a.access)).toEqual(['read', 'full']);
    expect(calls).toContain('PATCH /api/oauth/connections');
    expect(result.current.error).toBeNull();
  });

  it('goes back to the old level, and says so, when the server refuses', async () => {
    const { api } = server([app({ access: 'full' })], true);
    const { result } = renderHook(() => useConnectedApps(api));
    await waitFor(() => expect(result.current.apps).toHaveLength(1));
    await act(() => result.current.setAccess('a', 'read'));
    expect(result.current.apps[0].access).toBe('full');
    // It names the app, so another app's sheet doesn't show it.
    expect(result.current.error).toMatchObject({ appId: 'a', message: expect.stringMatching(/still do what it could before/) });
  });

  it('keeps an app that could not be disconnected, and drops one that was', async () => {
    const no = server([app()], true);
    const one = renderHook(() => useConnectedApps(no.api));
    await waitFor(() => expect(one.result.current.apps).toHaveLength(1));
    let done: boolean | undefined;
    await act(async () => void (done = await one.result.current.disconnect('a')));
    expect(done).toBe(false);
    expect(one.result.current.apps).toHaveLength(1);
    one.unmount();
    clearServerReadsForTests();
    const yes = server([app()]);
    const two = renderHook(() => useConnectedApps(yes.api));
    await waitFor(() => expect(two.result.current.apps).toHaveLength(1));
    await act(async () => void (done = await two.result.current.disconnect('a')));
    expect(done).toBe(true);
    expect(two.result.current.apps).toHaveLength(0);
  });

  it('names the level in the list, or the connect date on a server without levels', () => {
    expect(connectedAppMeta(app())).toBe('Read and add files · never used');
    expect(connectedAppMeta(app({ access: undefined }))).toMatch(/^Connected .* · never used$/);
  });
});
