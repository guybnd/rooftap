import { sessionRoute } from "@/lib/api-route";

// GET /api/calendar/status
// Response: { connected: boolean, settings: null | { selected_calendar_ids, suggest_mode,
//   dedicated_calendar_id, keywords, pull_window_past_days, pull_window_future_days,
//   default_import_visibility, pull_enabled, push_todos_enabled } }
// Never leaks access_token/refresh_token to the client.
export const GET = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin }) => {
  const { data: connection, error } = await admin
    .from("google_calendar_connections")
    .select(
      "selected_calendar_ids, suggest_mode, dedicated_calendar_id, keywords, pull_window_past_days, pull_window_future_days, default_import_visibility, pull_enabled, push_todos_enabled"
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;

  return {
    connected: !!connection,
    settings: connection ?? null,
  };
});
