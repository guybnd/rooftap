import { readAllRows, type GoogleCalendarEventWithAttribution } from '@homeup/core';
import { refuse, sessionRoute } from "@/lib/api-route";

// FLUX-157: overlay feed for the /calendar page + /home hub. Merges the
// caller's own staged events with OTHER group members' events they've shared
// (visibility='group'). Dismissed rows still render here (Decision 5) — only
// /api/calendar/suggestions filters state.

/** A query's instant, normalised (it goes into a filter string), or null when it isn't one. */
function isoParam(value: string | null): string | null {
  const at = value ? new Date(value) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
}

export const GET = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin, query }) => {
  const from = isoParam(query.get("from"));
  const to = isoParam(query.get("to"));
  if (!from || !to) {
    return refuse(400, "Missing from/to");
  }
  // A trip that began before the window still shows on its days inside it.
  const reachesWindow = `starts_at.gte.${from},ends_at.gte.${from}`;

  const { data: memberships } = await admin
    .from("group_members")
    .select("group_id")
    .eq("user_id", userId);
  const groupIds = Array.from(new Set((memberships ?? []).map((m) => m.group_id)));

  let otherUserIds: string[] = [];
  if (groupIds.length > 0) {
    const { data: otherMembers } = await admin
      .from("group_members")
      .select("user_id")
      .in("group_id", groupIds)
      .neq("user_id", userId);
    otherUserIds = Array.from(new Set((otherMembers ?? []).map((m) => m.user_id)));
  }

  // FLUX-233 #5/#6: pull_enabled gates the READ path too, not just calendar-sync's
  // write path — toggling it off must hide events immediately without deleting the
  // already-pulled rows (edge case in the ticket).
  const connectionUserIds = Array.from(new Set([userId, ...otherUserIds]));
  const { data: connections } = await admin
    .from("google_calendar_connections")
    .select("user_id, pull_enabled")
    .in("user_id", connectionUserIds);
  const pullDisabledUserIds = new Set(
    (connections ?? []).filter((c) => c.pull_enabled === false).map((c) => c.user_id)
  );

  const pullEnabledForSelf = !pullDisabledUserIds.has(userId);
  const sharedUserIds = otherUserIds.filter((id) => !pullDisabledUserIds.has(id));

  const ownQuery = pullEnabledForSelf
    ? readAllRows<GoogleCalendarEventWithAttribution>(() =>
        admin.from("google_calendar_events").select("*").eq("user_id", userId).or(reachesWindow).lte("starts_at", to),
      )
    : null;

  // Never queried unless sharedUserIds is non-empty — a private row of member A
  // structurally cannot reach this response for member B (Note 1).
  const sharedQuery =
    sharedUserIds.length > 0
      ? readAllRows<GoogleCalendarEventWithAttribution>(() =>
          admin
            .from("google_calendar_events")
            .select("*")
            .in("user_id", sharedUserIds)
            .eq("visibility", "group")
            .or(reachesWindow)
            .lte("starts_at", to),
        )
      : null;

  const [ownResult, sharedResult] = await Promise.all([
    ownQuery ?? Promise.resolve({ data: [], error: null }),
    sharedQuery ?? Promise.resolve({ data: [], error: null }),
  ]);
  if (ownResult.error) throw ownResult.error;
  if (sharedResult.error) throw sharedResult.error;

  const own: GoogleCalendarEventWithAttribution[] = ownResult.data ?? [];
  const shared: GoogleCalendarEventWithAttribution[] = (sharedResult.data ?? []).map(
    (row) => ({ ...row, sharedByUserId: row.user_id })
  );

  const events = [...own, ...shared].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
  );

  return { events };
});
