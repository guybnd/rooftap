// GET /api/server-update (core app-release.ts, server-updater.ts): a newer
// server release and the one-click updater's progress, told only to the
// people who run the server. POST /api/server-update/install starts an
// update. Signed through the phone's API client (lib/api-client.ts); both
// calls need a signed-in person.
import { signedInFetch as authed } from '@/lib/api-client';

export async function fetchServerUpdate(): Promise<unknown> {
  const res = await authed('/api/server-update');
  if (!res.ok) throw new Error(`Server responded ${res.status}`);
  return res.json();
}

export async function startServerUpdate(version: string): Promise<void> {
  const res = await authed('/api/server-update/install', {
    method: 'POST',
    body: JSON.stringify({ version }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? 'The server could not start the update.');
  }
}
