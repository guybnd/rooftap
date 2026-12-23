// @vitest-environment jsdom
// HOUP-1117: a Scout run stays on the device once opened, and only the server's
// own "not found" says that it isn't there.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetReachForTests, setDeviceOnline } from '../../data/reach';
import { configureLocalPrefs } from '../../local-prefs';
import { createShopperApi } from './shopper-api';
import { useScoutThread, type ScoutThreadApi } from './use-scout-thread';

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
});
afterEach(() => {
  configureLocalPrefs(null);
  resetReachForTests();
});

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const search = { id: 's1', thread_id: null, status: 'done' };
const open = (load: () => Promise<unknown>) => renderHook(() => useScoutThread('s1', { load, send: vi.fn() } as unknown as ScoutThreadApi));

it('draws a run that was opened here before with no connection', async () => {
  const online = open(async () => ({ search, picks: [] }));
  await flush();
  expect(online.result.current.root?.id).toBe('s1');
  online.unmount();

  setDeviceOnline(false);
  const offline = open(async () => { throw new TypeError('Network request failed'); });
  await flush();
  expect(offline.result.current.root?.id).toBe('s1');
  expect(offline.result.current.loadFailed).toBe(false);
});

it('a failed load is not "not found", and reads again when the connection is back', async () => {
  let up = false;
  const load = vi.fn(async () => {
    if (!up) throw new TypeError('Network request failed');
    return { search, picks: [] };
  });
  setDeviceOnline(false);
  const { result } = open(load);
  await flush();
  expect(result.current.thread).toBeUndefined();
  expect(result.current.loadFailed).toBe(true);
  up = true;
  await act(async () => setDeviceOnline(true));
  await flush();
  expect(result.current.root?.id).toBe('s1');
  expect(result.current.loadFailed).toBe(false);
});

it('the server\'s own "not found" is, also over a copy kept here', async () => {
  const online = open(async () => ({ search, picks: [] }));
  await flush();
  online.unmount();
  // Through the real API, so the error is the one it throws.
  const api = createShopperApi(async () => new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
  const { result } = open(() => api.scoutRun('s1'));
  await flush();
  expect(result.current.thread).toBeNull();
});
