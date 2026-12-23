// Who gets which push, and what it says, for the notify-* Edge Functions. Each
// function loads rows and sends; the decisions live here as plain functions so
// core's vitest suite can check them (packages/core/src/notify-plans.test.ts).
// Imports only the other pure twins in _shared, never a URL or npm: package.
import { addedAssignees, assigneesOf, type AssigneeFields } from "./assignees.ts";
import { eventDays } from "./event-days.ts";
import { leaveAlertMinutes, leavePushDue, leavePushPayload, type TravelEvent } from "./event-travel.ts";
import { addDaysISO, binNamesPhrase, binTurn, localDateTime } from "./bin-schedule.ts";
import { taskOpenHref } from "./module-rules.ts";
import { snoozeCategoryId, type SnoozeKind } from "./notification-snooze.ts";

/** The time zone for a reader or household that never set one. */
export const FALLBACK_TIMEZONE = "Australia/Sydney";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  // tag dedupes one logical notification across a user's devices.
  tag: string;
  // Snooze buttons on the phone: which kind of reminder this is. The phone
  // registers one notification category per kind
  // (packages/core/src/notification-snooze.ts). Left out, the push has no buttons.
  snooze?: SnoozeKind;
  // An event reminder's start, so a snooze never lands after the event.
  startsAt?: string;
  // HOUP-876: a tag push carries what a Reply from the phone's notification
  // needs: the comment table, the item, and who to tag back.
  reply?: CommentReply;
}

/** What the phone's Reply button posts a comment to, and who it tags back. */
export interface CommentReply {
  table: string;
  fkColumn: string;
  itemId: string;
  to: string;
  toName: string;
}

/** The phone's notification category with the Reply button (apps/mobile lib/comment-reply.ts). */
export const COMMENT_REPLY_CATEGORY = "comment-reply";

/** One push and the people it goes to. */
export interface PushPlan {
  to: string[];
  payload: PushPayload;
}

/** `zone` when the runtime knows it, otherwise the fallback. */
export function zoneOrFallback(zone: string | null | undefined): string {
  if (!zone) return FALLBACK_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return FALLBACK_TIMEZONE;
  }
}

// ---------------------------------------------------------------------------
// Tasks

export interface PushTask extends AssigneeFields {
  id: string;
  group_id: string;
  template_key: string | null;
  title: string;
  /** A Just me to-do: only `assigned_to` hears of it. */
  private?: boolean | null;
}

export interface DueTask extends PushTask {
  due_date: string;
  due_time: string | null;
}

/**
 * The due dates a run reads: wide enough to hold today and tomorrow in
 * every time zone. dueTaskPushes then picks by each reader's own day.
 */
export function dueWindow(now: Date): { from: string; to: string } {
  const utcDay = now.toISOString().slice(0, 10);
  return { from: addDaysISO(utcDay, -1), to: addDaysISO(utcDay, 2) };
}

/** Wall-clock "HH:MM[:SS]" as a compact 12 hour label (FLUX-144). */
export function formatTaskTime(time: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) return time;
  const h = Number(m[1]);
  const period = h < 12 ? "am" : "pm";
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${m[2]}${period}`;
}

/**
 * The reminder for a task due today or tomorrow: to everyone on it. Null when
 * it is due another day, or the module that owns the task is off (a bill
 * reminder with Costs off).
 */
export function dueTaskPush(task: DueTask, today: string, enabled: ReadonlySet<string>): PushPlan | null {
  const url = taskOpenHref(task, enabled);
  const to = assigneesOf(task);
  const dueToday = task.due_date === today;
  if (!url || to.length === 0 || (!dueToday && task.due_date !== addDaysISO(today, 1))) return null;
  const when = dueToday ? "due today" : "due tomorrow";
  const at = task.due_time ? ` at ${formatTaskTime(task.due_time)}` : "";
  return {
    to,
    payload: {
      title: enabled.has("household") ? "Task reminder" : "Reminder",
      body: `${task.title} is ${when}${at}`,
      url,
      tag: `due-${task.id}`,
      snooze: "task",
    },
  };
}

/**
 * The reminders for a task on this run, by each reader's own day. `dayOf`
 * gives a person's local date, or undefined for someone this run leaves out.
 */
export function dueTaskPushes(
  task: DueTask,
  dayOf: (userId: string) => string | undefined,
  enabled: ReadonlySet<string>,
): PushPlan[] {
  const readersByDay = new Map<string, string[]>();
  for (const userId of assigneesOf(task)) {
    const today = dayOf(userId);
    if (today) readersByDay.set(today, [...(readersByDay.get(today) ?? []), userId]);
  }
  return [...readersByDay].flatMap(([today, to]) => {
    const plan = dueTaskPush(task, today, enabled);
    return plan ? [{ ...plan, to }] : [];
  });
}

/**
 * "Assigned to you": only to the people newly on the task, never to the person
 * who put themselves on it. `actor` is null when the server made the change.
 */
export function assignedTaskPush(
  task: PushTask,
  before: AssigneeFields | null | undefined,
  enabled: ReadonlySet<string>,
  actor: string | null = null,
): PushPlan | null {
  const to = addedAssignees(before, task).filter((id) => id !== actor);
  const url = taskOpenHref(task, enabled);
  if (!url || to.length === 0) return null;
  return {
    to,
    payload: {
      title: enabled.has("household") ? "New task assigned" : "Reminder assigned to you",
      body: task.title || "A task was assigned to you",
      url,
      tag: `assigned-${task.id}`,
      snooze: "task",
    },
  };
}

/** A comment cut to `max` characters, with an ellipsis when cut. */
export function commentSnippet(text: string | null | undefined, max = 80): string {
  const t = (text ?? "").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/**
 * "New comment": to everyone on the task and everyone who commented before,
 * never to the person who wrote it. Once the to-do is Just me, only to its
 * owner: the others can't open it any more.
 */
export function taskCommentPush(
  task: PushTask,
  comment: { id?: string; user_id: string; content: string },
  priorCommenters: readonly (string | null)[],
  enabled: ReadonlySet<string>,
  // HOUP-876: people this comment tags get the tag push instead, never both.
  skip: readonly string[] = [],
): PushPlan | null {
  // A tap opens the to-do with its comments open at this comment, like the
  // tag push (before, it opened the list with nothing open).
  const url = comment.id
    ? commentHref({ kind: "task", id: task.id, title: task.title, template_key: task.template_key }, comment.id, enabled)
    : taskOpenHref(task, enabled);
  if (!url) return null;
  const to = new Set<string>(assigneesOf(task));
  for (const id of priorCommenters) if (id) to.add(id);
  if (task.private) for (const id of [...to]) if (id !== task.assigned_to) to.delete(id);
  to.delete(comment.user_id);
  for (const id of skip) to.delete(id);
  if (to.size === 0) return null;
  return {
    to: [...to],
    payload: {
      title: `New comment: ${task.title}`,
      body: commentSnippet(comment.content),
      url,
      tag: `comment-${task.id}`,
      snooze: "task",
    },
  };
}

// ---------------------------------------------------------------------------
// Tags in comments (HOUP-876)

/** An item a comment hangs on, as the tag push needs it. */
export interface CommentItem {
  kind: "task" | "cost" | "setup" | "policy";
  id: string;
  title: string;
  /** A Just me row, and its owner (assigned_to; created_by on policies). */
  private?: boolean | null;
  owner?: string | null;
  /** To-dos only: where a to-do opens (a bill reminder opens in Costs). */
  template_key?: string | null;
}

/** Where each kind of comment lives: table and the column naming its item. */
export const COMMENT_TABLES: Record<CommentItem["kind"], { table: string; fkColumn: string }> = {
  task: { table: "household_task_comments", fkColumn: "household_task_id" },
  cost: { table: "cost_item_comments", fkColumn: "cost_item_id" },
  setup: { table: "setup_item_comments", fkColumn: "setup_item_id" },
  policy: { table: "insurance_policy_comments", fkColumn: "insurance_policy_id" },
};

/**
 * The people who can see an item: its owner for a Just me row (nobody when
 * the owner is gone), else the household. The twin of core comment-mentions.ts itemReaders (checked by
 * comment-mentions.test.ts).
 */
export function commentReaders(item: { private?: boolean | null; owner?: string | null }, members: readonly string[]): string[] {
  if (item.private) return item.owner && members.includes(item.owner) ? [item.owner] : [];
  return [...new Set(members)];
}

/** Where a tag push opens: the item, with its comments open at this comment. */
export function commentHref(item: CommentItem, commentId: string, enabled: ReadonlySet<string>): string | null {
  if (item.kind === "task") {
    const href = taskOpenHref({ id: item.id, template_key: item.template_key ?? null }, enabled);
    if (!href) return null;
    return href.startsWith("/tasks?") ? `${href}&comment=${commentId}` : href;
  }
  if (item.kind === "policy") {
    // The policy's card opens; its updates are a row on it (HOUP-837).
    return enabled.has("insurance") ? `/insurance?policy=${item.id}&comment=${commentId}` : null;
  }
  const module = item.kind === "cost" ? "costs" : "setup";
  if (!enabled.has(module)) return null;
  return `/${module}?focus=${item.id}&comment=${commentId}`;
}

/**
 * "Ava tagged you": to each person the comment tags who is in the household
 * and can see the item, never the writer. Null when nobody is left or the
 * item's module is off.
 */
export function mentionPush(
  item: CommentItem,
  comment: { id: string; user_id: string; content: string; mentions?: readonly string[] | null },
  authorName: string,
  members: readonly string[],
  enabled: ReadonlySet<string>,
): PushPlan | null {
  const readers = new Set(commentReaders(item, members));
  const to = [...new Set(comment.mentions ?? [])].filter((id) => readers.has(id) && id !== comment.user_id);
  const url = commentHref(item, comment.id, enabled);
  if (!url || to.length === 0) return null;
  const { table, fkColumn } = COMMENT_TABLES[item.kind];
  return {
    to,
    payload: {
      title: `${authorName} tagged you · ${item.title || "an item"}`,
      body: commentSnippet(comment.content, 140),
      url,
      tag: `mention-${comment.id}`,
      reply: { table, fkColumn, itemId: item.id, to: comment.user_id, toName: authorName },
    },
  };
}

/**
 * A member's first name for a push title, from get_member_profiles. The twin
 * of core mentions.ts mentionName, with "Someone" when nothing is set.
 */
export function pushFirstName(profile: { display_name?: string | null; email?: string | null } | null | undefined): string {
  const full = profile?.display_name?.trim() || profile?.email?.split("@")[0]?.trim() || "";
  const first = full.split(/\s+/)[0] ?? "";
  return first.replace(/[^\p{L}\p{N}_'-]/gu, "") || "Someone";
}

// ---------------------------------------------------------------------------
// Calendar

export interface ReaderEvent {
  created_by: string | null;
  private: boolean;
}

/** Who an event's pushes go to: its household, or only the person who made a private one. */
export function eventReaders(event: ReaderEvent, members: readonly string[]): string[] {
  if (event.private) return event.created_by ? [event.created_by] : [];
  return [...new Set(members)];
}

/** The calendar on an event's first day: the reader's own day, or an all-day event's date. */
export function calendarHref(event: { starts_at: string; is_all_day?: boolean | null }, timeZone: string): string {
  return `/calendar?date=${eventDays(event, timeZone).first}`;
}

/** An event reminder, with the forecast at home added when there is one. */
export function eventReminderPush(
  event: { id: string; starts_at: string; is_all_day?: boolean | null },
  daysBefore: number,
  timeZone: string,
  text: { title: string; body: string },
  forecast: string | null,
): PushPayload {
  return {
    title: text.title,
    body: forecast ? `${text.body}. ${forecast[0].toUpperCase()}${forecast.slice(1)}` : text.body,
    url: calendarHref(event, timeZone),
    tag: `event-${event.id}-${daysBefore}`,
    snooze: "event",
    startsAt: event.starts_at,
  };
}

export interface LeaveEvent extends TravelEvent, ReaderEvent {
  id: string;
}

export interface LeaveSettings {
  timezone?: string | null;
  leave_alert_minutes?: number | null;
}

/**
 * The readers due a "Leave by" push on this run, each with their own lead
 * time, skipping anyone already pushed for this start time.
 */
export function leaveDueReaders(
  event: LeaveEvent,
  readers: readonly string[],
  settingsOf: ReadonlyMap<string, LeaveSettings>,
  sentFor: ReadonlyMap<string, string>,
  now: Date,
): string[] {
  return readers.filter((userId) =>
    leavePushDue(event, now, leaveAlertMinutes(settingsOf.get(userId)?.leave_alert_minutes), sentFor.get(userId) ?? null)
  );
}

/** The "Leave by" push for one reader, in their time zone. */
export function leavePush(event: LeaveEvent, settings: LeaveSettings | undefined): PushPayload {
  const timeZone = zoneOrFallback(settings?.timezone);
  const { title, body } = leavePushPayload(event, timeZone);
  return { title, body, url: calendarHref(event, timeZone), tag: `leave-${event.id}`, snooze: "leave" };
}

// ---------------------------------------------------------------------------
// Bin night

export interface BinPlanRow {
  group_id: string;
  push_at: string | null;
  rotation: string[] | null;
  rotation_anchor: string | null;
  out_for: string | null;
  timezone: string | null;
}

/**
 * The collection date this run should push for: tomorrow in the plan's time
 * zone, once its push time has passed tonight and the bins aren't marked out.
 * Null when it isn't time yet, or the bins are already out.
 */
export function binNightCollection(plan: BinPlanRow, now: Date): string | null {
  if (!plan.push_at) return null;
  const local = localDateTime(now, zoneOrFallback(plan.timezone));
  if (local.time < plan.push_at) return null;
  const collection = addDaysISO(local.date, 1);
  return plan.out_for === collection ? null : collection;
}

/** Whoever's turn it is on a collection's usual day (binDueDate), or the whole household with no rotation. */
export function binNightReaders(plan: BinPlanRow, dueDate: string, members: readonly string[]): string[] {
  const turn = binTurn(plan.rotation ?? [], plan.rotation_anchor, dueDate);
  return turn ? [turn] : [...new Set(members)];
}

export function binNightPush(groupId: string, collection: string, bins: readonly { name: string }[]): PushPayload {
  return {
    title: "Bins out tonight",
    body: `${binNamesPhrase(bins)}, collected tomorrow morning.`,
    url: "/bins",
    tag: `bins-${groupId}-${collection}`,
    snooze: "bins",
  };
}

// ---------------------------------------------------------------------------
// Delivery

/** One Expo push message: the phone reads `data.url` on a tap and `categoryId` for snooze buttons. */
export function expoMessage(token: string, payload: PushPayload) {
  return {
    to: token,
    title: payload.title,
    body: payload.body,
    data: {
      url: payload.url,
      ...(payload.startsAt ? { startsAt: payload.startsAt } : {}),
      ...(payload.reply ? { reply: payload.reply } : {}),
    },
    ...(payload.snooze ? { categoryId: snoozeCategoryId(payload.snooze) } : {}),
    ...(payload.reply ? { categoryId: COMMENT_REPLY_CATEGORY } : {}),
  };
}

export interface ExpoPushTicket {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string };
}

/**
 * Reads Expo's tickets for one chunk of tokens, in order: how many went out,
 * which tokens to prune (DeviceNotRegistered), the other failures, and the
 * tokens that got nothing though their device is there (no ticket counts too).
 */
export function readExpoTickets(
  tokens: readonly string[],
  tickets: readonly ExpoPushTicket[],
): { sent: number; stale: string[]; failed: ExpoPushTicket[]; missed: string[] } {
  let sent = 0;
  const stale: string[] = [];
  const failed: ExpoPushTicket[] = [];
  tickets.forEach((ticket, i) => {
    if (ticket.status === "ok") sent++;
    else if (ticket.details?.error === "DeviceNotRegistered" && tokens[i]) stale.push(tokens[i]);
    else failed.push(ticket);
  });
  const missed = tokens.filter((token, i) => tickets[i]?.status !== "ok" && !stale.includes(token));
  return { sent, stale, failed, missed };
}

/** Web push status codes that mean the subscription is gone and should be pruned. */
export function isStaleWebPushStatus(status: number | undefined): boolean {
  return status === 404 || status === 410;
}
