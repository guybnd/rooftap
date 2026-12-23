import { refuse, sessionRoute } from "@/lib/api-route";

// FLUX-157: clear a suggestion without importing it. The row stays in the
// overlay (state='dismissed') — only a real 'suggested' row can be dismissed.

export const POST = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin, json }) => {
  const { eventId } = await json<{ eventId?: string }>();
  if (!eventId) return refuse(400, "Missing eventId");
  const { data, error } = await admin
    .from("google_calendar_events")
    .update({ state: "dismissed" })
    .eq("id", eventId)
    .eq("user_id", userId)
    .eq("state", "suggested")
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    return refuse(400, "not_a_suggestion");
  }

  return { ok: true };
});
