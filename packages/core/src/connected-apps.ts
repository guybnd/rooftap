'use client';

// The apps a person connected to the MCP server by signing in (HOUP-1103):
// one list, with what each app may do, for both settings panels. The phone
// and the web draw it with their own rows; the reads, the changes and the
// words are here.

import { useCallback, useState } from 'react';
import type { AppAccess } from './app-access';
import { APP_ACCESS_LEVELS } from './app-access';
import type { ApiClient } from './api-client';
import { timeAgo } from './relative-time';
import { useServerRead } from './data/use-server-read';

export interface ConnectedApp {
  id: string;
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** Marked on the connect screen as heard by the whole household. Absent from older servers. */
  sharedDevice?: boolean;
  /** What the app may do. Absent from a server without the levels. */
  access?: AppAccess;
}

/** The app's own name, saying so when the whole room hears it. */
export function connectedAppName(app: ConnectedApp): string {
  return app.sharedDevice ? `${app.clientName} (shared device)` : app.clientName;
}

const lastUsed = (app: ConnectedApp) => (app.lastUsedAt ? `last used ${timeAgo(app.lastUsedAt)}` : 'never used');

/** The line under an app in the list: its level and last use. H6: one middle dot. */
export function connectedAppMeta(app: ConnectedApp): string {
  const level = APP_ACCESS_LEVELS.find((l) => l.value === app.access)?.label ?? `Connected ${timeAgo(app.createdAt)}`;
  return `${level} · ${lastUsed(app)}`;
}

/** The line under the app's name once it is open. */
export function connectedAppSince(app: ConnectedApp): string {
  return `Connected ${timeAgo(app.createdAt)} · ${lastUsed(app)}`;
}

/** What went wrong, and with which app: another app's sheet never shows it. */
export interface ConnectedAppsError {
  appId?: string;
  message: string;
}

const PATH = '/api/oauth/connections';

export function useConnectedApps(api: Pick<ApiClient, 'fetch'>) {
  const [error, setError] = useState<ConnectedAppsError | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, refresh, update } = useServerRead<ConnectedApp[]>(
    'settings.connected-apps',
    'me',
    async () => {
      const res = await api.fetch(PATH);
      if (!res.ok) throw new Error(`Server responded ${res.status}`);
      return (await res.json()).connections as ConnectedApp[];
    },
    { onError: () => setError({ message: 'Could not load connected apps.' }) }
  );

  /** Sends one change, then shows what the server holds. `atOnce` shows it before the answer. */
  const change = useCallback(
    async (appId: string, show: (apps: ConnectedApp[]) => ConnectedApp[], send: () => Promise<Response>, failed: string, atOnce = false): Promise<boolean> => {
      setError(null);
      setBusy(true);
      if (atOnce) update(show);
      let done = false;
      try {
        done = (await send()).ok;
      } catch {
        // Offline: said below, and the list goes back to what the server holds.
      }
      if (!done) setError({ appId, message: failed });
      try {
        await refresh();
      } catch {
        // The list could not be read again. A change that failed must not stay on screen as if it worked.
        if (done) update(show);
        else if (atOnce && data) update(() => data);
      }
      setBusy(false);
      return done;
    },
    [data, refresh, update]
  );

  const setAccess = useCallback(
    (id: string, access: AppAccess) =>
      change(
        id,
        (apps) => apps.map((a) => (a.id === id ? { ...a, access } : a)),
        () => api.fetch(PATH, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, access }) }),
        'Could not change that app. It can still do what it could before.',
        true
      ),
    [api, change]
  );

  const disconnect = useCallback(
    (id: string) =>
      change(
        id,
        (apps) => apps.filter((a) => a.id !== id),
        () => api.fetch(`${PATH}?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
        'Could not disconnect that app. It is still connected.'
      ),
    [api, change]
  );

  return { apps: data ?? [], error, busy, setAccess, disconnect };
}
