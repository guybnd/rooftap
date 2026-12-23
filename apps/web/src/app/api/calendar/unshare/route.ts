import { refuse, sessionRoute } from "@/lib/api-route";

// FLUX-157: reverse of /api/calendar/share — flips visibility back to private.

export const POST = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin, json }) => {
  const { eventId } = await json<{ eventId?: string }>();
  if (!eventId) return refuse(400, "Missing eventId");
  const { data, error } = await admin
    .from("google_calendar_events")
    .update({ visibility: "private" })
    .eq("id", eventId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    return refuse(404, "Not found");
  }

  return { ok: true };
});
