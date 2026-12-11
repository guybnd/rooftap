// The calendar's forecast and travel lookups, through core's shared cache so
// both apps ask the same way. Web twin: apps/web/src/lib/event-lookups.ts.
// The request goes through the phone's API client, signed like calendar-api.ts.
import { createEventLookups } from '@homeup/core';
import { api, isNoServerError } from '@/lib/api-client';

export const eventLookups = createEventLookups(async (path) => {
  let res: Response;
  try {
    res = await api.fetch(path);
  } catch (err) {
    if (isNoServerError(err)) return null;
    throw err;
  }
  return res.ok ? res.json() : null;
});
