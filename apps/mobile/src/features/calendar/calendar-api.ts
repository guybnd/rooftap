// HOUP-100: native calls to /api/calendar/*, through core's shared client so
// request shapes match web. Signed through the phone's API client
// (lib/api-client.ts): native has no cookie jar for the web origin, and the
// backend's getSessionUser() (apps/web/src/lib/supabase/session.ts) accepts
// the Bearer token as a fallback to the cookie path.
import { createCalendarApi } from '@homeup/core';
import { api } from '@/lib/api-client';


export const calendarApi = createCalendarApi((path, init) =>
  api.fetch(path, {
    method: init?.method,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
);
