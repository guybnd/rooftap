// Morning summary push. Invoked every 15 minutes by pg_cron (migration
// 20261207100000_morning_summary). For each person with notifications on a
// device, once their own time (user_settings.morning_summary_at, 7:30 am by
// default) has passed in their time zone, it sends what is on today: weather,
// occasions, events, to-dos due and overdue, bins tonight, dinner and the
// first to-do tomorrow. Once a day per person (morning_summary_pushes), and
// again when a failed send kept it from them (_shared/send-once.ts).
//
// What a person sees follows the apps' privacy rules: "Just me" to-dos and
// private events only reach their owner, kept occasions never reach the
// people they're kept from, and modules that are off are left out. The rules
// are in _shared/morning-summary.ts.
//
// Plus households (and self-hosted servers) can have the Assistant write it:
// the web app's /api/notify/morning-summary turns the lines into a few
// sentences. Without SITE_URL, or when that fails, the plain list goes out.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.111.0";
import { createAdmin, requireServiceRole, sendToUsers } from "../_shared/send-push.ts";
import { createModuleLookup, taskOwnerModule } from "../_shared/modules.ts";
import { addDaysISO, binDueDate, binNamesPhrase, binTurn, binsCollectedOn, type TwinChange, type TwinStream } from "../_shared/bin-schedule.ts";
import { eventForecastTextFrom, openMeteoEventForecastUrl } from "../_shared/event-forecast.ts";
import { zoneOrFallback } from "../_shared/notify-plans.ts";
import { sendOnce, summaryNote } from "../_shared/send-once.ts";
import {
  buildMorningSummary,
  morningSummaryDue,
  morningSummaryPush,
  type MorningSummary,
  type SummaryEvent,
  type SummaryTask,
} from "../_shared/morning-summary.ts";

interface SettingsRow {
  user_id: string;
  timezone: string | null;
  morning_summary: boolean | null;
  morning_summary_at: string | null;
  morning_summary_quiet: boolean | null;
  morning_summary_ai: boolean | null;
}

const SITE_URL = (Deno.env.get("SITE_URL") ?? "").replace(/\/+$/, "");

Deno.serve(async (req) => {
  const denied = requireServiceRole(req);
  if (denied) return denied;
  try {
    const admin = createAdmin();
    const now = new Date();

    // Only people with a device that takes pushes.
    const [{ data: subs, error: subsError }, { data: tokens, error: tokensError }] = await Promise.all([
      admin.from("push_subscriptions").select("user_id"),
      admin.from("device_push_tokens").select("user_id"),
    ]);
    if (subsError) throw subsError;
    if (tokensError) throw tokensError;
    const users = [...new Set([...(subs ?? []), ...(tokens ?? [])].map((r) => r.user_id as string))];
    if (users.length === 0) return Response.json({ ok: true, due: 0, sent: 0 });

    const [{ data: settings, error: settingsError }, { data: memberships, error: membersError }] = await Promise.all([
      admin
        .from("user_settings")
        .select("user_id, timezone, morning_summary, morning_summary_at, morning_summary_quiet, morning_summary_ai")
        .in("user_id", users),
      admin.from("group_members").select("group_id, user_id").in("user_id", users),
    ]);
    if (settingsError) throw settingsError;
    if (membersError) throw membersError;
    const settingsOf = new Map(((settings ?? []) as SettingsRow[]).map((s) => [s.user_id, s]));
    const groupOf = new Map((memberships ?? []).map((m) => [m.user_id as string, m.group_id as string]));

    const modulesFor = createModuleLookup(admin);
    let due = 0;
    let sent = 0;
    let pruned = 0;
    let written = 0;
    for (const userId of users) {
      const s = settingsOf.get(userId);
      const timeZone = zoneOrFallback(s?.timezone);
      const date = morningSummaryDue(s, now, timeZone);
      const groupId = groupOf.get(userId);
      if (!date || !groupId) continue;

      const note = summaryNote(userId, date, now);
      try {
        // Building the summary is part of the send: when it fails, the next run tries again.
        const result = await sendOnce(admin, note, [userId], async () => {
          const summary = await summaryFor(admin, { userId, groupId, today: date, timeZone, enabled: await modulesFor(groupId) });
          if (summary.quiet && s?.morning_summary_quiet === false) return { sent: 0, pruned: 0, reached: [], missed: [] };
          let text: { title: string; lines: string[] } = summary;
          // A second try sends the plain list: the Assistant writes, and costs, once a day.
          if (!summary.quiet && s?.morning_summary_ai !== false && !note.retry) {
            const ai = await assistantWritten(userId, groupId, date, summary);
            if (ai) {
              text = ai;
              written += 1;
            }
          }
          return sendToUsers(admin, groupId, [userId], morningSummaryPush(userId, date, text));
        });
        if (result.claimed) due += 1;
        sent += result.sent;
        pruned += result.pruned;
      } catch (err) {
        console.error("morning summary claim failed", err);
      }
    }

    return Response.json({ ok: true, due, sent, pruned, written });
  } catch (err) {
    console.error("notify-morning-summary failed", err);
    return Response.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
});

/** Reads today's rows for one person and builds their plain summary. */
async function summaryFor(
  admin: SupabaseClient,
  ctx: { userId: string; groupId: string; today: string; timeZone: string; enabled: Set<string> },
): Promise<MorningSummary> {
  const { userId, groupId, today, timeZone, enabled } = ctx;
  const tomorrow = addDaysISO(today, 1);
  const parts = await Promise.all([
    // To-dos, bills and document reminders due up to tomorrow, while the module that owns each is on.
    admin
      .from("household_tasks")
      .select("*") // "*": waiting_since (HOUP-837) is there only on servers that have it
      .eq("group_id", groupId)
      .eq("deleted", false)
      .eq("done", false)
      .not("due_date", "is", null)
      .lte("due_date", tomorrow)
      .then(({ data }) => ((data ?? []) as (SummaryTask & { template_key: string | null })[]).filter((t) => enabled.has(taskOwnerModule(t)))),
    // Events a day either side of today, ones under way included; buildMorningSummary keeps the person's own day.
    enabled.has("calendar")
      ? admin
          .from("events")
          .select("title, starts_at, ends_at, is_all_day, private, created_by, assigned_to, assignees")
          .eq("group_id", groupId)
          .eq("deleted", false)
          .or(`starts_at.gte.${addDaysISO(today, -1)}T00:00:00Z,ends_at.gte.${addDaysISO(today, -1)}T00:00:00Z`)
          .lt("starts_at", new Date(Date.parse(`${tomorrow}T00:00:00Z`) + 86_400_000).toISOString())
          .then(({ data }) => (data ?? []) as SummaryEvent[])
      : [],
    enabled.has("bins") ? binsTonight(admin, groupId, userId, tomorrow) : null,
    enabled.has("meals") && enabled.has("recipes") ? dinnerToday(admin, groupId, today) : null,
    enabled.has("occasions") ? occasionsToday(admin, groupId, userId, today) : [],
    weatherToday(admin, groupId, today),
  ]);
  const [tasks, events, bins, dinner, occasions, weather] = parts;
  return buildMorningSummary({ userId, today, timeZone, tasks, events, bins, dinner, occasions, weather });
}

/** Bins going out tonight, when it is this person's turn or there is no rotation. */
async function binsTonight(admin: SupabaseClient, groupId: string, userId: string, collection: string) {
  const { data: plan } = await admin
    .from("bin_plans")
    .select("rotation, rotation_anchor, out_for")
    .eq("group_id", groupId)
    .eq("deleted", false)
    .limit(1)
    .maybeSingle();
  const [{ data: streams }, { data: changes }] = await Promise.all([
    admin.from("bin_streams").select("id, name, weekday, every_weeks, anchor_date, sort_order").eq("group_id", groupId).eq("deleted", false),
    admin
      .from("bin_changes")
      .select("stream_id, on_date, moved_to")
      .eq("group_id", groupId)
      .eq("deleted", false)
      .gte("on_date", addDaysISO(collection, -15))
      .lte("on_date", addDaysISO(collection, 15)),
  ]);
  const bins = binsCollectedOn((streams ?? []) as TwinStream[], (changes ?? []) as TwinChange[], collection);
  if (bins.length === 0) return null;
  const due = binDueDate((streams ?? []) as TwinStream[], (changes ?? []) as TwinChange[], collection);
  const turn = binTurn((plan?.rotation as string[] | null) ?? [], (plan?.rotation_anchor as string | null) ?? null, due);
  if (turn && turn !== userId) return null;
  return { names: binNamesPhrase(bins), out: plan?.out_for === collection };
}

/** Tonight's dinner from the meal plan: its dishes, or a label such as "Out". */
async function dinnerToday(admin: SupabaseClient, groupId: string, today: string): Promise<string | null> {
  const { data: entries } = await admin
    .from("meal_plan_entries")
    .select("recipe_id, label, role, position")
    .eq("group_id", groupId)
    .eq("deleted", false)
    .eq("date", today)
    .eq("slot", "dinner")
    .order("position");
  if (!entries?.length) return null;
  const ids = entries.map((e) => e.recipe_id).filter(Boolean) as string[];
  const { data: recipes } = ids.length ? await admin.from("recipes").select("id, title").in("id", ids).eq("deleted", false) : { data: [] };
  const titleOf = new Map((recipes ?? []).map((r) => [r.id as string, r.title as string]));
  const mains = entries.filter((e) => e.recipe_id && titleOf.has(e.recipe_id) && e.role !== "side" && e.role !== "dessert");
  const titled = (mains.length ? mains : entries.filter((e) => e.recipe_id && titleOf.has(e.recipe_id))).map((e) => titleOf.get(e.recipe_id)!);
  if (titled.length) return titled.length > 1 ? `${titled[0]} + ${titled.length - 1} more` : titled[0];
  return (entries.find((e) => e.label)?.label as string | undefined) ?? null;
}

/** Birthdays and other days today, without the ones kept from this person. */
async function occasionsToday(admin: SupabaseClient, groupId: string, userId: string, today: string): Promise<string[]> {
  const { data } = await admin
    .from("occasions")
    .select("title, kind, person_id, date, repeats, hidden_from")
    .eq("group_id", groupId)
    .eq("deleted", false);
  return (data ?? [])
    .filter((o) => !((o.hidden_from as string[] | null) ?? []).includes(userId))
    .filter((o) => (o.repeats ? String(o.date).slice(5, 10) === today.slice(5) : o.date === today))
    .map((o) => (o.person_id === userId && o.kind === "birthday" ? "Your birthday" : (o.title as string)));
}

/** The day's forecast at the household's home, when it has one. */
async function weatherToday(admin: SupabaseClient, groupId: string, today: string): Promise<string | null> {
  const { data: g } = await admin.from("groups").select("home_lat, home_lng").eq("id", groupId).maybeSingle();
  if (g?.home_lat == null || g?.home_lng == null) return null;
  try {
    const res = await fetch(openMeteoEventForecastUrl(Number(g.home_lat), Number(g.home_lng), today), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    return eventForecastTextFrom(await res.json(), null);
  } catch {
    return null;
  }
}

/**
 * The Assistant's few sentences from the web app, for Plus households and
 * self-hosted servers. Null (the plain list goes out) without SITE_URL, for a
 * household without Plus, or on any failure.
 */
async function assistantWritten(
  userId: string,
  groupId: string,
  date: string,
  summary: MorningSummary,
): Promise<{ title: string; lines: string[] } | null> {
  if (!SITE_URL) return null;
  const secret = Deno.env.get("PUSH_NOTIFY_SECRET") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  try {
    const res = await fetch(`${SITE_URL}/api/notify/morning-summary`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ user_id: userId, group_id: groupId, date, title: summary.title, lines: summary.lines }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      if (res.status !== 402 && res.status !== 404) console.error("morning summary: assistant answered", res.status);
      return null;
    }
    const body = (await res.json()) as { title?: unknown; body?: unknown };
    if (typeof body.title !== "string" || typeof body.body !== "string" || !body.body.trim()) return null;
    return { title: body.title.trim() || summary.title, lines: [body.body.trim()] };
  } catch (err) {
    console.error("morning summary: assistant unreachable", err instanceof Error ? err.message : err);
    return null;
  }
}
