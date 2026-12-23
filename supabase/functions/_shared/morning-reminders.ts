// To-do and event reminders reach each person in their own morning, once a
// day. The jobs run every 15 minutes: morningReaders finds the people whose
// morning it is and who heard nothing yet today, and claimMorning writes that
// down (morning_reminder_pushes) just before the sends, so clock changes, a
// new time zone and two runs at once never send twice or skip a day.
// sendMorning takes it back for people nothing reached, so the next run tries
// them again.
// No Deno imports, so core's tests can run it.
import { localDateTime } from "./bin-schedule.ts";
import { MORNING_SUMMARY_DEFAULT_AT, morningSummaryAt, type MorningSummarySettings } from "./morning-summary.ts";
import { zoneOrFallback, type PushPlan } from "./notify-plans.ts";
import { readAllRows } from "./read-all-rows.ts";

/** The service client, as far as this file needs it. */
interface Admin {
  // deno-lint-ignore no-explicit-any
  from(table: string): any;
}

interface ReminderSettings extends MorningSummarySettings {
  user_id: string;
  timezone?: string | null;
}

export type ReminderKind = "tasks" | "events";

/** When reminders go out, on the person's own clock. */
export const REMINDER_AT = "08:00";
/** A morning summary time later than this doesn't move them: they are for the morning. */
const OWN_TIME_LATEST = "11:00";
/** A run that comes late still sends until here. */
export const REMINDER_UNTIL = "12:00";

/** Ids per request: they travel in the address, which has a length limit. */
const IDS_AT_ONCE = 200;

/** One person whose morning it is. */
export interface MorningReader {
  today: string;
  timeZone: string;
}

/** The person's reminder time: their morning summary's when they picked one, else 8 am. */
export function reminderAt(settings: MorningSummarySettings | null | undefined): string {
  const own = morningSummaryAt(settings);
  return settings?.morning_summary !== false && own !== MORNING_SUMMARY_DEFAULT_AT && own <= OWN_TIME_LATEST ? own : REMINDER_AT;
}

/** The person's local date while it is their morning, from their reminder time until noon; otherwise null. */
export function reminderDay(settings: MorningSummarySettings | null | undefined, now: Date, timeZone: string): string | null {
  const local = localDateTime(now, timeZone);
  return local.time >= reminderAt(settings) && local.time < REMINDER_UNTIL ? local.date : null;
}

function chunks<T>(list: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(list.length / IDS_AT_ONCE) }, (_, i) => list.slice(i * IDS_AT_ONCE, (i + 1) * IDS_AT_ONCE));
}

/** Everyone with a device whose morning it is and who had no reminders of this kind today. */
export async function morningReaders(admin: Admin, kind: ReminderKind, now: Date): Promise<Map<string, MorningReader>> {
  const devices = await Promise.all(
    ["push_subscriptions", "device_push_tokens"].map((table) =>
      readAllRows<{ user_id: string }>(() => admin.from(table).select("id, user_id")),
    ),
  );
  for (const { error } of devices) if (error) throw error;
  const users = [...new Set(devices.flatMap(({ data }) => data ?? []).map((r) => r.user_id))];

  const readers = new Map<string, MorningReader>();
  for (const ids of chunks(users)) {
    const { data, error } = await admin.from("user_settings").select("user_id, timezone, morning_summary, morning_summary_at").in("user_id", ids);
    if (error) throw error;
    const settingsOf = new Map(((data ?? []) as ReminderSettings[]).map((s) => [s.user_id, s]));
    const due = new Map<string, MorningReader>();
    for (const id of ids) {
      const settings = settingsOf.get(id);
      const timeZone = zoneOrFallback(settings?.timezone);
      const today = reminderDay(settings, now, timeZone);
      if (today) due.set(id, { today, timeZone });
    }
    if (due.size === 0) continue;
    const { data: sent, error: sentError } = await admin
      .from("morning_reminder_pushes")
      .select("user_id, local_date")
      .eq("kind", kind)
      .in("user_id", [...due.keys()])
      .in("local_date", [...new Set([...due.values()].map((r) => r.today))]);
    if (sentError) throw sentError;
    for (const row of (sent ?? []) as { user_id: string; local_date: string }[]) if (due.get(row.user_id)?.today === row.local_date) due.delete(row.user_id);
    for (const [id, reader] of due) readers.set(id, reader);
  }
  return readers;
}

/**
 * Writes down that these people are getting today's reminders, and gives back
 * the ones this run may send to: a person another run wrote down first is left
 * out. Call it after every read that can fail, right before sending.
 */
export async function claimMorning(
  admin: Admin,
  kind: ReminderKind,
  readers: ReadonlyMap<string, MorningReader>,
): Promise<Map<string, MorningReader>> {
  const claimed = new Map<string, MorningReader>();
  for (const part of chunks([...readers])) {
    const { data, error } = await admin
      .from("morning_reminder_pushes")
      .upsert(
        part.map(([user_id, { today }]) => ({ user_id, kind, local_date: today })),
        { onConflict: "user_id,kind,local_date", ignoreDuplicates: true },
      )
      .select("user_id");
    // These people stay unclaimed, so the next run tries them again.
    if (error) console.error("claiming reminders failed", error.message);
    for (const row of (data ?? []) as { user_id: string }[]) claimed.set(row.user_id, readers.get(row.user_id)!);
  }
  return claimed;
}

/** One reminder of a run: who it is for, and its pushes to the ones this run claimed. */
export interface MorningPush {
  groupId: string;
  to: readonly string[];
  plans(claimed: ReadonlyMap<string, MorningReader>): PushPlan[] | Promise<PushPlan[]>;
}

/** What sendToUsers answers. */
interface Delivery {
  sent: number;
  pruned: number;
  reached: string[];
  missed: string[];
}

/**
 * Claims the day for `waiting`, sends them their reminders, and gives the day
 * back to anyone a failure kept every reminder from. Someone who got one keeps
 * the day, or the next run would send that one twice. `deliver` (sendToUsers)
 * may throw only before it sends anything.
 */
export async function sendMorning(
  admin: Admin,
  kind: ReminderKind,
  waiting: ReadonlyMap<string, MorningReader>,
  pushes: readonly MorningPush[],
  deliver: (groupId: string, plan: PushPlan) => Promise<Delivery>,
): Promise<{ readers: number; sent: number; pruned: number; released: number }> {
  const claimed = await claimMorning(admin, kind, waiting);
  const reached = new Set<string>();
  const missed = new Set<string>();
  let sent = 0;
  let pruned = 0;
  for (const push of pushes) {
    const to = push.to.filter((id) => claimed.has(id));
    if (to.length === 0) continue;
    // One failed reminder must not take the others with it.
    let plans: PushPlan[] = [];
    try {
      plans = await push.plans(claimed);
    } catch (err) {
      console.error(`a morning reminder (${kind}) failed`, err);
      for (const id of to) missed.add(id);
    }
    for (const plan of plans) {
      try {
        const result = await deliver(push.groupId, plan);
        sent += result.sent;
        pruned += result.pruned;
        for (const id of result.reached) reached.add(id);
        for (const id of result.missed) missed.add(id);
      } catch (err) {
        console.error(`a morning reminder (${kind}) failed`, err);
        for (const id of plan.to) missed.add(id);
      }
    }
  }
  const release = [...missed].filter((id) => !reached.has(id));
  await releaseMorning(admin, kind, release.map((id) => [id, claimed.get(id)!] as const));
  return { readers: claimed.size, sent, pruned, released: release.length };
}

/** Takes back claimMorning's note for these people. */
async function releaseMorning(admin: Admin, kind: ReminderKind, readers: readonly (readonly [string, MorningReader])[]): Promise<void> {
  for (const day of new Set(readers.map(([, { today }]) => today))) {
    for (const ids of chunks(readers.filter(([, { today }]) => today === day).map(([id]) => id))) {
      const { error } = await admin.from("morning_reminder_pushes").delete().eq("kind", kind).eq("local_date", day).in("user_id", ids);
      if (error) console.error("releasing reminders failed", error.message);
    }
  }
}
