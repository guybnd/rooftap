// @vitest-environment jsdom
// Pushes come back for a person who had them on, also when the app never
// restarted between two people (HOUP-1086): the phone keeps this hook mounted
// through a sign-out.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetCachePersonForTests } from './data/cache-person';
import { arriveOnDevice, configureDevicePerson, leaveDevice, sessionStarted } from './data/device-person';
import { configureStoreEnvironment } from './data/store-environment';
import { setModuleRows } from './modules-store';
import type { PushState } from './notification-ask';
import { useNotificationAsk } from './use-notification-ask';

const device = new Map<string, string>();
let push: PushState = 'on';
const readPush = vi.fn(async () => push);
const enable = vi.fn(async () => {
  push = 'on';
  return { ok: true } as const;
});

beforeEach(() => {
  device.clear();
  resetCachePersonForTests();
  configureStoreEnvironment({ keyValue: { getItem: (k: string) => device.get(k) ?? null, setItem: (k: string, v: string) => void device.set(k, v) } } as never);
  configureDevicePerson({
    pushOff: async () => {
      const had = push === 'on';
      push = 'off';
      return had;
    },
    clearAnswers: () => {},
  });
  setModuleRows([]);
});
afterEach(cleanup);

it('turns pushes back on for the person who returns, not for the one in between', async () => {
  await arriveOnDevice('ann');
  const { result, rerender } = renderHook(({ person }: { person: string | null }) => useNotificationAsk({ ready: person !== null, readPush, person, enable }), { initialProps: { person: 'ann' as string | null } });
  await waitFor(() => expect(enable).toHaveBeenCalledOnce());
  enable.mockClear();

  await act(leaveDevice);
  expect(push).toBe('off');
  rerender({ person: null });
  await arriveOnDevice('ben');
  rerender({ person: 'ben' });
  await waitFor(() => expect(result.current.open).toBe(true));
  expect(enable).not.toHaveBeenCalled();
  act(() => result.current.later());

  await act(leaveDevice);
  rerender({ person: null });
  await arriveOnDevice('ann');
  rerender({ person: 'ann' });
  await waitFor(() => expect(enable).toHaveBeenCalledOnce());
  expect(result.current.open).toBe(false);
});

it('turns them back on after the same person signs out and in', async () => {
  push = 'on';
  enable.mockClear();
  readPush.mockClear();
  await arriveOnDevice('ann');
  const { rerender } = renderHook(({ person }: { person: string | null }) => useNotificationAsk({ ready: person !== null, readPush, person, enable }), { initialProps: { person: 'ann' as string | null } });
  await waitFor(() => expect(enable).toHaveBeenCalledOnce());
  enable.mockClear();
  await act(leaveDevice);
  rerender({ person: null });
  sessionStarted('ann', 'SIGNED_IN');
  await arriveOnDevice('ann');
  rerender({ person: 'ann' });
  await waitFor(() => expect(enable).toHaveBeenCalledOnce());
});

it('registers a device that has them on again at each start, but never for the person before', async () => {
  push = 'on';
  enable.mockClear();
  await arriveOnDevice('ann');
  const start = (person: string) => renderHook(() => useNotificationAsk({ ready: true, readPush, person, enable }));
  start('ben');
  await waitFor(() => expect(readPush).toHaveBeenCalled());
  expect(enable).not.toHaveBeenCalled();
  // Signed out from another device: the server forgot this one, and it still reads as on.
  start('ann');
  await waitFor(() => expect(enable).toHaveBeenCalledOnce());
});
