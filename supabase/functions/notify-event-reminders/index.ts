// Calendar event reminders: by default a week before and the day before
// every event, or whichever days the event chose (`events.reminder_days`).
// Invoked every 15 minutes by pg_cron (migration 20261223150000); each person
// hears once a day, in their own morning (_shared/morning-reminders.ts), like
// notify-due-reminders. No request body is needed.
//
// A shared event reminds every member of its household; a private one only the
// person who made it. Each reader's own timezone (user_settings.timezone)
// decides which day "a week before" is.
//
// Modules (.docs/modules.md): nothing is sent for a household with Calendar off.
import {
  createAdmin,
  requireServiceRole,
  sendToUsers,
} from "../_shared/send-push.ts";
import { createModuleLookup } from "../_shared/modules.ts";
import { readAllRows } from "../_shared/read-all-rows.ts";
import {
  dueReminderDays,
  MAX_REMINDER_DAYS,
  eventReminderPayload,
  type ReminderEvent,
} from "../_shared/event-reminders.ts";
import { eventDays } from "../_shared/event-days.ts";
import { eventForecastTextFrom, openMeteoEventForecastUrl } from "../_shared/event-forecast.ts";
import { eventReaders, eventReminderPush } from "../_shared/notify-plans.ts";
import { morningReaders, sendMorning, type MorningPush } from "../_shared/morning-reminders.ts";

/** The event's start hour (0 to 23) on `timeZone`'s wall clock. */
function localHour(instant: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-AU", { timeZone, hour: "numeric", hourCycle: "h23" }).format(instant));
}

interface UpcomingEvent extends ReminderEvent {
  id: string;
  group_id: string;
  created_by: string | null;
  private: boolean;
}

Deno.serve(async (req) => {
  const denied = requireServiceRole(req);
  if (denied) return denied;
  try {
    const admin = createAdmin();
    const now = new Date();
    const waiting = await morningReaders(admin, "events", now);
    if (waiting.size === 0) return Response.json({ ok: true, readers: 0, events: 0, sent: 0, pruned: 0 });
    // The furthest reminder an event can choose is MAX_REMINDER_DAYS out; a day either side
    // covers every reader's timezone.
    const from = new Date(now.getTime() - 86_400_000);
    const to = new Date(now.getTime() + (MAX_REMINDER_DAYS + 2) * 86_400_000);

    const { data, error } = await readAllRows<UpcomingEvent>(() =>
      admin
        .from("events")
        .select("id, group_id, created_by, private, title, starts_at, is_all_day, location, reminder_days")
        .eq("deleted", false)
        .gte("starts_at", from.toISOString())
        .lte("starts_at", to.toISOString())
    );
    if (error) throw error;
    const events = data ?? [];

    const modulesFor = createModuleLookup(admin);
    const membersByGroup = new Map<string, string[]>();

    const readers = async (event: UpcomingEvent): Promise<string[]> => {
      if (event.private) return eventReaders(event, []);
      let members = membersByGroup.get(event.group_id);
      if (!members) {
        const { data: rows, error: membersError } = await admin
          .from("group_members")
          .select("user_id")
          .eq("group_id", event.group_id);
        if (membersError) throw membersError;
        members = (rows ?? []).map((r) => r.user_id as string);
        membersByGroup.set(event.group_id, members);
      }
      return eventReaders(event, members);
    };

    // The forecast at the household's home: the event's place isn't geocoded
    // here, and for weather a city's worth of distance hardly matters.
    const homeByGroup = new Map<string, { lat: number; lng: number } | null>();
    const homeOf = async (groupId: string) => {
      if (homeByGroup.has(groupId)) return homeByGroup.get(groupId) ?? null;
      const { data: g } = await admin.from("groups").select("home_lat, home_lng").eq("id", groupId).maybeSingle();
      const home = g?.home_lat != null && g?.home_lng != null ? { lat: Number(g.home_lat), lng: Number(g.home_lng) } : null;
      homeByGroup.set(groupId, home);
      return home;
    };
    const forecasts = new Map<string, Promise<unknown>>();
    const forecastFor = async (event: UpcomingEvent, timeZone: string): Promise<string | null> => {
      const home = await homeOf(event.group_id);
      if (!home) return null;
      const start = new Date(event.starts_at);
      const date = eventDays(event, timeZone).first;
      const key = `${event.group_id}:${date}`;
      let raw = forecasts.get(key);
      if (!raw) {
        raw = fetch(openMeteoEventForecastUrl(home.lat, home.lng, date), { signal: AbortSignal.timeout(5000) })
          .then((res) => (res.ok ? res.json() : null))
          .catch(() => null);
        forecasts.set(key, raw);
      }
      return eventForecastTextFrom(await raw, event.is_all_day ? null : localHour(start, timeZone));
    };

    let skipped = 0;
    const pushes: MorningPush[] = [];
    for (const event of events) {
      if (!(await modulesFor(event.group_id)).has("calendar")) {
        skipped++;
        continue;
      }
      for (const userId of await readers(event)) {
        pushes.push({
          groupId: event.group_id,
          to: [userId],
          plans: async (claimed) => {
            const { timeZone } = claimed.get(userId)!;
            const daysBefore = dueReminderDays(event, now, timeZone);
            if (daysBefore === null) return [];
            const text = eventReminderPayload(event, daysBefore, timeZone);
            const forecast = await forecastFor(event, timeZone);
            return [{ to: [userId], payload: eventReminderPush(event, daysBefore, timeZone, text, forecast) }];
          },
        });
      }
    }
    const result = await sendMorning(admin, "events", waiting, pushes, (groupId, plan) => sendToUsers(admin, groupId, plan.to, plan.payload));

    return Response.json({ ok: true, events: events.length, skipped, ...result });
  } catch (err) {
    console.error("notify-event-reminders failed", err);
    return Response.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
});
