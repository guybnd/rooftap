'use client';

// Whether this server has a newer release, for its admins (app-release.ts),
// and how a one-click update is going (server-updater.ts). Each platform
// passes its own fetch of GET /api/server-update (cookie on web, Bearer on
// the phone); the answer is asked once per signed-in person per app session
// and shared by every surface that shows it. While an update runs, an open
// panel asks again every few seconds. undefined = not known yet.

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAwakeInterval } from './hooks/use-awake-interval';
import { cleanServerUpdate, type ServerUpdate } from './app-release';
import { appToast } from './app-toast';
import {
  cleanServerUpdater,
  currentUpdaterStatus,
  serverUpdatePanelCopy,
  serverUpdatePanelKind,
  updaterRequestStuck,
  updaterStepRows,
  UPDATER_POLL_MS,
  type ServerUpdater,
} from './server-updater';

interface Answer {
  update: ServerUpdate | null;
  updater: ServerUpdater | null;
}

let answer: Answer | undefined;
let askedFor: string | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: Answer | undefined): void {
  answer = next;
  for (const l of listeners) l();
}

function clean(body: unknown): Answer {
  const b = (body ?? {}) as { update?: unknown; updater?: unknown };
  return { update: cleanServerUpdate(b.update), updater: cleanServerUpdater(b.updater) };
}

/**
 * Asks the server once for `userId`; later calls reuse the answer, and a new
 * person asks again. A failed ask (offline, signed out) is asked again next time.
 */
export function loadServerUpdate(fetchUpdate: () => Promise<unknown>, userId: string | null | undefined): Promise<void> {
  if (!userId) return Promise.resolve();
  if (userId !== askedFor) {
    askedFor = userId;
    loading = null;
    set(undefined);
  }
  if (answer !== undefined) return Promise.resolve();
  const ask: Promise<void> = (loading ??= fetchUpdate()
    .then((body) => {
      if (loading === ask) set(clean(body));
    })
    .catch(() => {
      if (loading === ask) loading = null;
    }));
  return ask;
}

/**
 * Asks again and keeps the last answer until the new one lands, so a panel
 * does not blink. A failure (the server restarting mid-update) keeps the last answer.
 */
export function refreshServerUpdate(fetchUpdate: () => Promise<unknown>): Promise<void> {
  if (!askedFor) return Promise.resolve();
  const forUser = askedFor;
  return fetchUpdate()
    .then((body) => {
      if (askedFor === forUser) set(clean(body));
    })
    .catch(() => {});
}

/** Forget the answer (tests). */
export function resetServerUpdate(): void {
  askedFor = null;
  loading = null;
  set(undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useAnswer(fetchUpdate: () => Promise<unknown>, userId: string | null | undefined): Answer | undefined {
  const value = useSyncExternalStore(subscribe, () => answer, () => undefined);
  useEffect(() => {
    void loadServerUpdate(fetchUpdate, userId);
  }, [fetchUpdate, userId]);
  return userId && userId === askedFor ? value : undefined;
}

/** The newer release this server's admin can install; null when none or not an admin. */
export function useServerUpdate(fetchUpdate: () => Promise<unknown>, userId: string | null | undefined): ServerUpdate | null | undefined {
  const value = useAnswer(fetchUpdate, userId);
  return value === undefined ? undefined : value.update;
}

/**
 * The server's one-click updater for its admin, or null (not an admin, or a
 * server too old to have one). Asks again every few seconds while an update runs.
 */
export function useServerUpdater(fetchUpdate: () => Promise<unknown>, userId: string | null | undefined): ServerUpdater | null | undefined {
  const value = useAnswer(fetchUpdate, userId);
  const updater = value?.updater;
  const busy =
    !!updater && ((updater.pending && !updaterRequestStuck(updater)) || currentUpdaterStatus(updater.status)?.state === 'running');
  useAwakeInterval(() => void refreshServerUpdate(fetchUpdate), UPDATER_POLL_MS, busy);
  return value === undefined ? undefined : (updater ?? null);
}

/** The two calls behind the panel and the toast, over the app's own way to reach its server. */
export interface ServerUpdateApi {
  fetchUpdate(): Promise<unknown>;
  startUpdate(version: string): Promise<void>;
}

const START_FAILED = 'The server could not start the update.';

/** Make one per app, outside any component: the hooks ask again when `fetchUpdate` changes. */
export function createServerUpdateApi(request: (path: string, init?: RequestInit) => Promise<Response>): ServerUpdateApi {
  return {
    async fetchUpdate() {
      const res = await request('/api/server-update', { cache: 'no-store' });
      if (!res.ok) throw new Error(`Server responded ${res.status}`);
      return res.json();
    },
    async startUpdate(version) {
      const res = await request('/api/server-update/install', { method: 'POST', body: JSON.stringify({ version }) });
      if (res.ok) return;
      // An answer that is not JSON has no reason to show; the plain message below stands in.
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? START_FAILED);
    },
  };
}

/** Settings > About's server update panel: what it shows, its confirm step and the start of a one-click update. Null when there is nothing to show. */
export function useServerUpdatePanel({ fetchUpdate, startUpdate }: ServerUpdateApi, userId: string | null | undefined) {
  const update = useServerUpdate(fetchUpdate, userId);
  const updater = useServerUpdater(fetchUpdate, userId);
  const [confirming, setConfirming] = useState(false);
  const [starting, setStarting] = useState(false);
  const kind = serverUpdatePanelKind(update, updater);
  if (!kind) return null;

  const status = currentUpdaterStatus(updater?.status ?? null);
  const latest = update?.latest;
  const wentWrong = kind === 'failed' || kind === 'rolled-back';

  const start = async () => {
    if (!latest) return;
    setStarting(true);
    try {
      await startUpdate(latest);
      setConfirming(false);
      await refreshServerUpdate(fetchUpdate);
    } catch (err) {
      appToast.error(err instanceof Error ? err.message : START_FAILED);
    } finally {
      setStarting(false);
    }
  };

  return {
    kind,
    update,
    latest,
    copy: serverUpdatePanelCopy(kind, update, updater),
    /** The version a finished update put on, for its big number. */
    doneVersion: kind === 'done' ? (status?.target ?? null) : null,
    steps: kind === 'running' || wentWrong ? updaterStepRows(status, updater?.pending) : [],
    confirming: confirming && !!latest,
    starting,
    /** The button that opens the confirm step, or null when there is no update to start. */
    startLabel: !latest ? null : kind === 'ready' ? `Update to ${latest}` : (wentWrong || kind === 'stuck') && updater?.installed ? 'Try again' : null,
    askToStart: () => setConfirming(true),
    notNow: () => setConfirming(false),
    start,
  };
}
