// Whether the server can be reached right now, in one place for both apps.
// "Offline" used to mean only that the device had no network. A phone on a
// weak signal, or on Wi-Fi with no internet behind it, counted as online, so
// pages waited for an answer that never came. Here the server also counts as
// out of reach when a request fails to get through, or a read has had no
// answer for SLOW_ANSWER_MS. While the device has a network, any answer brings
// it back.
//
// Each app tells it about the device's network (setDeviceOnline) and every
// request goes through watchedFetch: both Supabase clients and createApiClient
// use it, so no caller has to report anything. No hook here: the server's
// code loads this file too.

import { observable } from '@legendapp/state';

/** A read with no answer for this long: draw what is saved instead of waiting. */
export const SLOW_ANSWER_MS = 5_000;

/** Tracked: read it with `.get()` in a Legend selector, or through useReachable (use-reachable.ts). */
export const reachable$ = observable(true);

/** The device's own network, which is what the buttons that need it are gated on. */
export const deviceOnline$ = observable(true);

let deviceOnline = true;
let answering = true;

function settle(): void {
  if (deviceOnline$.peek() !== deviceOnline) deviceOnline$.set(deviceOnline);
  const next = deviceOnline && answering;
  if (reachable$.peek() !== next) reachable$.set(next);
}

/** The device's own network state, from each app's listener. */
export function setDeviceOnline(online: boolean): void {
  // A network that just came back gets the benefit of the doubt.
  if (online && !deviceOnline) answering = true;
  deviceOnline = online;
  settle();
}

function setAnswering(next: boolean): void {
  answering = next;
  settle();
}

export function isReachable(): boolean {
  return reachable$.peek();
}

/** Runs each time the server comes back into reach. Returns a stop. */
export function onReachAgain(run: () => void): () => void {
  return reachable$.onChange(({ value }) => {
    if (value) run();
  });
}

/** Resolves when the server comes back into reach, or after `maxMs` to have another look. */
export function reachedAgain(maxMs: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      stop();
      resolve();
    };
    const timer = setTimeout(done, maxMs);
    const stop = onReachAgain(done);
  });
}

const isRead = (input: unknown, init?: RequestInit): boolean => {
  const method = init?.method ?? (input as { method?: string } | null)?.method ?? 'GET';
  return /^(get|head)$/i.test(method);
};

/** `fetchImpl`, noting for the whole app whether the server answers. The call itself is unchanged. */
export function watchedFetch(fetchImpl: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init) => {
    // Only reads: an upload or an Assistant reply may take a minute with nothing wrong.
    const slow = isRead(input, init) ? setTimeout(() => setAnswering(false), SLOW_ANSWER_MS) : undefined;
    try {
      const res = await fetchImpl(input, init);
      setAnswering(true);
      return res;
    } catch (error) {
      // A call its own caller stopped (a page closed) says nothing about the server.
      if ((error as { name?: string } | null)?.name !== 'AbortError') setAnswering(false);
      throw error;
    } finally {
      clearTimeout(slow);
    }
  };
}

export function resetReachForTests(): void {
  deviceOnline = true;
  answering = true;
  settle();
}
