import { refuse, sessionRoute } from "@/lib/api-route";

// FLUX-157: ad-hoc "share to group" (Decision 7) — a visibility elevation
// only, never a push or an entity.

export const POST = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin, json }) => {
  const { eventId } = await json<{ eventId?: string }>();
  if (!eventId) return refuse(400, "Missing eventId");
  // Own events only — a missing/foreign row returns 404 without revealing
  // whether it exists under another user.
  const { data, error } = await admin
    .from("google_calendar_events")
    .update({ visibility: "group" })
    .eq("id", eventId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    return refuse(404, "Not found");
  }

  return { ok: true };
});
