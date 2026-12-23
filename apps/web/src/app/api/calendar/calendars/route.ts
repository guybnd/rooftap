import { getFreshAccessToken, listCalendars } from "@/lib/google-calendar";
import type { GoogleCalendarConnection } from '@homeup/core';
import { refuse, sessionRoute } from "@/lib/api-route";

// GET /api/calendar/calendars
// Response (200): { calendars: { id, summary, primary? }[] }
// Response (404): { error: "not_connected" } — no google_calendar_connections row for this user.
export const GET = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin }) => {
  const { data: connection, error } = await admin
    .from("google_calendar_connections")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!connection) return refuse(404, "not_connected");

  const accessToken = await getFreshAccessToken(connection as GoogleCalendarConnection);
  const calendars = await listCalendars(accessToken);

  return { calendars };
});

// PUT /api/calendar/calendars
// Body: { selected_calendar_ids?: string[], suggest_mode?: string, dedicated_calendar_id?: string|null,
//   keywords?: string[], pull_window_past_days?: number, pull_window_future_days?: number,
//   default_import_visibility?: 'private'|'group', pull_enabled?: boolean, push_todos_enabled?: boolean }
// Response: { ok: true }
export const PUT = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin, jsonOrNull }) => {
  const body = await jsonOrNull();
  if (!body || typeof body !== "object") {
    return refuse(400, "Invalid body");
  }

  const update: Record<string, unknown> = {};
  if (Array.isArray(body.selected_calendar_ids)) update.selected_calendar_ids = body.selected_calendar_ids;
  if (typeof body.suggest_mode === "string") update.suggest_mode = body.suggest_mode;
  if (body.dedicated_calendar_id === null || typeof body.dedicated_calendar_id === "string") {
    update.dedicated_calendar_id = body.dedicated_calendar_id;
  }
  if (Array.isArray(body.keywords)) update.keywords = body.keywords;
  if (typeof body.pull_window_past_days === "number") update.pull_window_past_days = body.pull_window_past_days;
  if (typeof body.pull_window_future_days === "number") update.pull_window_future_days = body.pull_window_future_days;
  if (body.default_import_visibility === "private" || body.default_import_visibility === "group") {
    update.default_import_visibility = body.default_import_visibility;
  }
  if (typeof body.pull_enabled === "boolean") update.pull_enabled = body.pull_enabled;
  if (typeof body.push_todos_enabled === "boolean") update.push_todos_enabled = body.push_todos_enabled;

  if (Object.keys(update).length === 0) {
    return refuse(400, "No valid fields");
  }
  const { error } = await admin
    .from("google_calendar_connections")
    .update(update)
    .eq("user_id", userId);
  if (error) throw error;

  return { ok: true };
});
