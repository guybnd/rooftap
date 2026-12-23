import { requireModules } from "@/lib/server-modules";
import { zonedDateTime, type GoogleCalendarEvent } from '@homeup/core';
import { refuse, sessionRoute } from "@/lib/api-route";

// FLUX-157: convert a staged google_calendar_events row into a real
// appointment/task. Echo-control order matters: the google_calendar_pushed_events
// mapping row is inserted BEFORE the appointment/task row, so the calendar-push
// Edge Function (fired by the appointments/household_tasks AFTER INSERT trigger)
// sees the importer already has a mapping and skips re-pushing a duplicate
// Google event to them — it still fans out to every OTHER connected member.

// household_tasks.due_date/due_time are naive wall-clock values with no zone of
// their own (see supabase/migrations/20260617000002_add_household_task_due_time.sql).
// FLUX-228: resolved from the importing user's user_settings.timezone; this is
// only the fallback for a missing/null row. Kept in lockstep with the twin
// constant in supabase/functions/calendar-push/index.ts.
const DEFAULT_CALENDAR_TIMEZONE = "Australia/Sydney";

// Splits a staged google_calendar_events row into a wall-clock date + optional
// time, using the row's authoritative is_all_day flag (captured straight from
// Google's start.date vs start.dateTime at pull time) rather than re-deriving
// it from starts_at — a UTC-midnight heuristic misclassifies any timed event
// that happens to start at local midnight in the target timezone.
function splitStartsAt(
  startsAt: string,
  isAllDay: boolean,
  timezone: string,
): { due_date: string; due_time: string | null } {
  if (isAllDay) {
    // All-day events pull from Google as a date-only value with no time
    // component to lose — safe to slice directly with no zone conversion.
    return { due_date: startsAt.slice(0, 10), due_time: null };
  }
  const { date, time } = zonedDateTime(new Date(startsAt), timezone);
  return { due_date: date, due_time: time };
}

export const POST = sessionRoute({ modules: ["google-calendar"] }, async ({ userId, admin, json }) => {
  const { eventId, target, apartmentId } = await json<{ eventId?: string; target?: "appointment" | "task"; apartmentId?: string }>();
  if (!eventId || (target !== "appointment" && target !== "task")) {
    return refuse(400, "Invalid request");
  }
  // A viewing lands in Home Search and a to-do in Tasks: neither is created
  // in a switched-off module (module-features.ts, calendar.viewings / calendar.tasks).
  const targetOff = await requireModules(userId, target === "appointment" ? "search" : "household");
  if (targetOff) return targetOff;

  const { data: event, error: eventError } = await admin
    .from("google_calendar_events")
    .select("*")
    .eq("id", eventId)
    .eq("user_id", userId)
    .maybeSingle();
  if (eventError) throw eventError;
  if (!event) return refuse(404, "Not found");
  const row = event as GoogleCalendarEvent;
  if (row.state === "imported") {
    return refuse(400, "already_imported");
  }

  const newId = crypto.randomUUID();

  if (target === "appointment") {
    if (!apartmentId) {
      return refuse(400, "Missing apartmentId");
    }

    const { data: apartment, error: apartmentError } = await admin
      .from("apartments")
      .select("group_id")
      .eq("id", apartmentId)
      .maybeSingle();
    if (apartmentError) throw apartmentError;
    if (!apartment) return refuse(404, "Not found");

    const { data: membership, error: membershipError } = await admin
      .from("group_members")
      .select("group_id")
      .eq("group_id", apartment.group_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) return refuse(403, "Not authorized");

    const { error: pushedError } = await admin.from("google_calendar_pushed_events").insert({
      user_id: userId,
      entity_type: "appointment",
      entity_id: newId,
      gcal_event_id: row.gcal_event_id,
      synced_at: new Date().toISOString(),
      // Adopts the importer's OWN pre-existing Google event purely to
      // suppress a duplicate push back to themselves (Decision 6 echo
      // control) — origin:'import' tells calendar-push/calendar-sync/the
      // disconnect route to never write to or delete this event.
      origin: "import",
    });
    if (pushedError) throw pushedError;

    const { error: appointmentError2 } = await admin.from("appointments").insert({
      id: newId,
      user_id: userId,
      group_id: apartment.group_id,
      apartment_id: apartmentId,
      scheduled_at: row.starts_at,
      notes: row.description,
    });
    if (appointmentError2) throw appointmentError2;

    const { error: updateError } = await admin
      .from("google_calendar_events")
      .update({ state: "imported", imported_appointment_id: newId })
      .eq("id", eventId);
    if (updateError) throw updateError;
  } else {
    const { data: membership, error: membershipError } = await admin
      .from("group_members")
      .select("group_id")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) return refuse(400, "No group");

    const { data: settings, error: settingsError } = await admin
      .from("user_settings")
      .select("timezone")
      .eq("user_id", userId)
      .maybeSingle();
    if (settingsError) throw settingsError;
    const timezone = settings?.timezone ?? DEFAULT_CALENDAR_TIMEZONE;

    const { due_date, due_time } = splitStartsAt(row.starts_at, row.is_all_day, timezone);

    const { error: pushedError } = await admin.from("google_calendar_pushed_events").insert({
      user_id: userId,
      entity_type: "task",
      entity_id: newId,
      gcal_event_id: row.gcal_event_id,
      synced_at: new Date().toISOString(),
      // See the appointment branch above — echo-control adoption of the
      // importer's own pre-existing Google event, never Rooftap-owned.
      origin: "import",
    });
    if (pushedError) throw pushedError;

    const { error: taskError } = await admin.from("household_tasks").insert({
      id: newId,
      group_id: membership.group_id,
      title: row.title ?? "Imported event",
      due_date,
      due_time,
      done: false,
      assigned_to: userId,
      private: false,
      notes: row.description,
      deleted: false,
      sort_order: 0,
    });
    if (taskError) throw taskError;

    const { error: updateError } = await admin
      .from("google_calendar_events")
      .update({ state: "imported", imported_task_id: newId })
      .eq("id", eventId);
    if (updateError) throw updateError;
  }

  return { ok: true, createdId: newId };
});
