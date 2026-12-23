// GET /api/server-update (core app-release.ts, server-updater.ts): a newer
// server release and the one-click updater's progress, told only to the
// people who run the server. POST /api/server-update/install starts an
// update. Signed through the phone's API client (lib/api-client.ts); both
// calls need a signed-in person.
import { createServerUpdateApi } from '@homeup/core';
import { signedInFetch } from '@/lib/api-client';

export const serverUpdate = createServerUpdateApi(signedInFetch);
