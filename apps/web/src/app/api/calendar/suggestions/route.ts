import { readAllRows, type GoogleCalendarEvent } from '@homeup/core';
import { sessionRoute } from "@/lib/api-route";

// FLUX-157: classifier-flagged, viewing-looking events awaiting the user's
// import/dismiss decision. Own rows only — suggestions are never shared.

export const GET = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin }) => {
  const { data, error } = await readAllRows<GoogleCalendarEvent>(
    () => admin.from("google_calendar_events").select("*").eq("user_id", userId).eq("state", "suggested"),
    { by: "starts_at" },
  );
  if (error) throw error;

  return { suggestions: data ?? [] };
});
