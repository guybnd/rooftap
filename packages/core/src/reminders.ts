// FLUX-116: unified expiry-reminder engine. One place that maps an "origin"
// (a cost, a document, a tracked item) to a household_task via a stable
// template_key, so reminders are created/updated/removed idempotently and can be
// found again to surface an "Open reminder" link on the origin. Generalised from
// the original cost-only cost-reminders.ts (which now delegates here).

import type { SupabaseClient } from '@supabase/supabase-js';
import { readAllRows } from './data/read-all-rows';
import { answered } from './data/kept-reads';
import { addDaysISO, todayISO } from './date-utils';
import { reminderSourceByPrefix, reminderSourceOf, type ReminderOriginKind } from './reminder-sources';

export const REMINDER_LEAD_DAYS = 14;

export type { ReminderOriginKind };

/** Stable template_key for a reminder: `<prefix>:<originId>:<sub>` (sub e.g. expiry|contract|discount). */
export function reminderKey(kind: ReminderOriginKind, originId: string, sub = 'expiry'): string {
  return `${reminderSourceOf(kind).prefix}:${originId}:${sub}`;
}

/** Reverse a template_key into its origin, or null if it isn't a reminder key. */
export function parseReminderKey(
  templateKey: string | null
): { kind: ReminderOriginKind; originId: string; sub: string } | null {
  if (!templateKey) return null;
  const idx = templateKey.indexOf(':');
  if (idx < 0) return null;
  const prefix = templateKey.slice(0, idx);
  const kind = reminderSourceByPrefix(prefix)?.kind;
  if (!kind) return null;
  const rest = templateKey.slice(idx + 1);
  // An id never holds a colon, but what follows it may (Health's `book:<due>`).
  const end = rest.indexOf(':');
  if (end < 0) return null;
  return { kind, originId: rest.slice(0, end), sub: rest.slice(end + 1) };
}

/** The day a reminder is about when it comes before it (a check to book, asked weeks ahead), from its key. Null for the rest. */
export function reminderAboutDay(templateKey: string | null): string | null {
  const parsed = parseReminderKey(templateKey);
  const sub = parsed && reminderSourceOf(parsed.kind).aboutSub;
  const day = sub && parsed.sub.startsWith(`${sub}:`) ? parsed.sub.slice(sub.length + 1) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/** The reminder due date: REMINDER_LEAD_DAYS before expiry, or today if that's past. */
// Plain YYYY-MM-DD strings compare in date order. The old Date version
// clamped to local midnight and then read the UTC day, so east of UTC the
// "today" it returned was yesterday (HOUP-866).
export function reminderLeadDate(expiryISO: string, today = todayISO()): string {
  const lead = addDaysISO(expiryISO.slice(0, 10), -REMINDER_LEAD_DAYS);
  return lead < today ? today : lead;
}

/**
 * What a reminder is made from. `previous` in a sync is the same facts before
 * the edit: only what differs reaches the to-do, so renaming a file never
 * takes the to-do off the person it was given to, or back from the day it was
 * moved to.
 */
export interface ReminderFacts {
  title?: string;
  assignedTo?: string | null;
  /** The date the reminder is about (YYYY-MM-DD). */
  date?: string | null;
  /** What the due day is worked out from, when that is more than `date`. */
  dueFrom?: string | null;
}

export interface SyncReminderArgs {
  groupId: string;
  templateKey: string;
  /** The date the reminder is about (YYYY-MM-DD). Null/empty removes the reminder. */
  date: string | null;
  title: string;
  assignedTo?: string | null;
  notes?: string;
  /** The day the to-do is due. Unset: REMINDER_LEAD_DAYS before `date`. */
  due?: string;
  /** What the due day is worked out from, when that is more than `date` (a lease's notice deadline). */
  dueFrom?: string | null;
  /** The facts before this edit. */
  previous?: ReminderFacts;
  /** The person asked for a reminder: one they finished or deleted for this same date comes back as a new one. */
  asked?: boolean;
  /** Only change a reminder that is open now; never add or remove one. */
  follow?: boolean;
}

interface ReminderRow {
  id: string;
  done: boolean;
  deleted?: boolean | null;
  assigned_to: string | null;
  assignees?: string[] | null;
  notes: string | null;
}

/** A finished or deleted reminder's key once a newer one took its place. It still names where the to-do came from. */
const PAST = '.past';

/** The date an automatic reminder says it is about: "Auto-reminder from Documents. Expires: 2027-06-20." */
function dateInNotes(notes: string | null): string | null {
  return /^Auto-reminder from [^:]*:\s*(\d{4}-\d{2}-\d{2})/.exec(notes ?? '')?.[1] ?? null;
}

const isOpen = (row: ReminderRow) => !row.done && !row.deleted;

/** The to-do holding a key: the open one when there is one, else the newest finished or deleted. */
async function reminderRow(supabase: SupabaseClient, groupId: string, templateKey: string): Promise<ReminderRow | null> {
  const { data, error } = await readAllRows<ReminderRow>(
    () =>
      supabase
        .from('household_tasks')
        .select('*') // "*": assignees is there only on servers that have it
        .eq('group_id', groupId)
        .eq('template_key', templateKey),
    { by: 'updated_at', descending: true },
  );
  if (error) throw error;
  const rows = data ?? [];
  return rows.find(isOpen) ?? rows[0] ?? null;
}

/** Adds a reminder. A finished or deleted one under the same key stays as it was (its tick still counts) and gives the key up. */
async function addReminder(
  supabase: SupabaseClient,
  groupId: string,
  templateKey: string,
  old: ReminderRow | null,
  fields: { title: string; due_date: string | null; assigned_to: string | null; notes: string | null },
): Promise<string | null> {
  if (old) {
    const { error } = await supabase.from('household_tasks').update({ template_key: `${templateKey}${PAST}` }).eq('id', old.id);
    if (error) throw error;
  }
  const { data, error } = await supabase
    .from('household_tasks')
    .insert({
      group_id: groupId,
      ...fields,
      recurrence_days: null,
      done: false,
      private: false,
      template_key: templateKey,
      sort_order: 0,
    })
    .select('id')
    .single();
  if (error) throw error;
  return (data?.id as string) ?? null;
}

/**
 * Keeps one reminder in step with the thing it is about. The rule, for files,
 * bills and the lease alike:
 * - its date moved: a new reminder is due. An open one moves to it; a finished
 *   or deleted one is left alone and a new to-do is added.
 * - anything else changed: only that part of an open reminder follows. A
 *   finished or deleted one stays that way.
 * Returns the to-do's id, or null when there is none. Throws when the server
 * refuses.
 */
export async function syncReminder(
  supabase: SupabaseClient,
  { groupId, templateKey, date, title, assignedTo = null, notes, due, dueFrom = date, previous, asked = false, follow = false }: SyncReminderArgs,
): Promise<string | null> {
  const existing = await reminderRow(supabase, groupId, templateKey);
  if (follow && !(date && existing && isOpen(existing))) return existing?.id ?? null;

  if (!date) {
    // A finished one is history, not a reminder: it stays.
    if (existing && isOpen(existing)) {
      const { error } = await supabase.from('household_tasks').delete().eq('id', existing.id);
      if (error) throw error;
    }
    return null;
  }

  const due_date = due ?? reminderLeadDate(date);
  // The to-do says itself which date it is about, so an edit made offline or by
  // the Assistant is still seen as a move on the next save.
  const moved = !existing || (dateInNotes(existing.notes) ?? previous?.date ?? null) !== date;

  if (!existing || (!isOpen(existing) && (moved || asked))) {
    return addReminder(supabase, groupId, templateKey, existing, { title, due_date, assigned_to: assignedTo, notes: notes ?? null });
  }
  if (!isOpen(existing)) return existing.id;

  const patch: Record<string, unknown> = {};
  if (moved || (previous?.dueFrom !== undefined && previous.dueFrom !== dueFrom)) {
    patch.due_date = due_date;
    patch.notes = notes ?? null;
  }
  if (previous?.title !== undefined && previous.title !== title) patch.title = title;
  // Someone picked in Tasks stays: only the person the origin gave it to follows the origin.
  if (assignedTo && previous?.assignedTo !== undefined && previous.assignedTo !== assignedTo && existing.assigned_to === previous.assignedTo) {
    patch.assigned_to = assignedTo;
    if (existing.assignees) patch.assignees = null;
  }
  if (Object.keys(patch).length > 0) {
    const { error } = await supabase.from('household_tasks').update(patch).eq('id', existing.id);
    if (error) throw error;
  }
  return existing.id;
}

/** Adds a reminder the person asked for, unless an open one is there already (fallback for items without an expiry). */
export async function createManualReminder(
  supabase: SupabaseClient,
  { groupId, templateKey, title, dueDate = null, assignedTo = null, notes }: {
    groupId: string; templateKey: string; title: string;
    dueDate?: string | null; assignedTo?: string | null; notes?: string;
  }
): Promise<string | null> {
  const existing = await reminderRow(supabase, groupId, templateKey);
  if (existing && isOpen(existing)) return existing.id;
  return addReminder(supabase, groupId, templateKey, existing, { title, due_date: dueDate, assigned_to: assignedTo, notes: notes ?? null });
}

/** The open reminder to-do for a template_key, or null when there is none to open. */
export async function findReminderTaskId(
  supabase: SupabaseClient,
  groupId: string,
  templateKey: string
): Promise<string | null> {
  const row = await reminderRow(supabase, groupId, templateKey);
  return row && isOpen(row) ? row.id : null;
}

/** Delete reminders by template_key (e.g. when the origin is deleted). Throws when the server refuses. */
export async function deleteReminders(
  supabase: SupabaseClient,
  groupId: string,
  templateKeys: string[]
): Promise<void> {
  if (templateKeys.length === 0) return;
  const { error } = await supabase
    .from('household_tasks')
    .delete()
    .eq('group_id', groupId)
    .in('template_key', templateKeys);
  if (error) throw error;
}

// ── Document reminders ───────────────────────────────────────────────────────

const documentReminderTitle = (name: string) => `Renew ${name}`;
const documentReminderNotes = (expiryISO: string) => `Auto-reminder from Documents. Expires: ${expiryISO}.`;

/**
 * What a document's expiry reminder needs after its name or date changed:
 * the to-do's new fields, 'remove' when the date is gone, or null for nothing.
 * A title someone wrote themselves stays.
 */
export function documentReminderChange(
  task: { title: string },
  was: { name: string; expiryDate: string | null },
  now: { name: string; expiryDate: string | null },
  /** The person's own day: a server's can be yesterday. */
  today?: string,
): { title?: string; due_date?: string; notes?: string } | 'remove' | null {
  if (now.expiryDate !== was.expiryDate && !now.expiryDate) return 'remove';
  const change: { title?: string; due_date?: string; notes?: string } = {};
  if (now.name !== was.name && task.title === documentReminderTitle(was.name)) change.title = documentReminderTitle(now.name);
  if (now.expiryDate && now.expiryDate !== was.expiryDate) {
    change.due_date = reminderLeadDate(now.expiryDate, today);
    change.notes = documentReminderNotes(now.expiryDate);
  }
  return Object.keys(change).length ? change : null;
}

/**
 * Auto-sync a document's expiry reminder. Removes it when expiry is cleared.
 * `was` is the file before an edit, `asked` a tap on Remind me, `follow` a change nobody asked a reminder for.
 */
export async function syncDocumentReminder(
  supabase: SupabaseClient,
  doc: { id: string; groupId: string; name: string; expiryDate: string | null; was?: { name: string; expiryDate: string | null }; asked?: boolean; follow?: boolean }
): Promise<string | null> {
  return syncReminder(supabase, {
    groupId: doc.groupId,
    templateKey: reminderKey('document', doc.id, 'expiry'),
    date: doc.expiryDate,
    title: documentReminderTitle(doc.name),
    previous: doc.was && { title: documentReminderTitle(doc.was.name), date: doc.was.expiryDate },
    asked: doc.asked,
    follow: doc.follow,
    notes: doc.expiryDate ? documentReminderNotes(doc.expiryDate) : undefined,
  });
}

/** Remove every reminder of a document (call when the document is deleted): its expiry one and any taken from the Filed card. */
export async function deleteDocumentReminder(
  supabase: SupabaseClient,
  groupId: string,
  documentId: string
): Promise<void> {
  await supabase
    .from('household_tasks')
    .delete()
    .eq('group_id', groupId)
    .like('template_key', `${reminderKey('document', documentId, '')}%`);
}

/** The key of a reminder taken from a read suggestion (HOUP-1055), apart from the document's own expiry reminder. */
export function readReminderKey(documentId: string, suggestionIndex: number): string {
  return reminderKey('document', documentId, `read-${suggestionIndex}`);
}

/** The household's open document reminder to-dos (id and template key), for documentReminderMap. HOUP-908. */
export async function listDocumentReminderTasks(
  supabase: SupabaseClient,
  groupId: string,
): Promise<{ id: string; template_key: string | null }[]> {
  const result = await readAllRows<{ id: string; template_key: string | null }>(() =>
    supabase
      .from('household_tasks')
      .select('id, template_key')
      .eq('group_id', groupId)
      .eq('done', false)
      .eq('deleted', false)
      .like('template_key', 'doc-reminder:%'),
  );
  return answered<{ id: string; template_key: string | null }>(result);
}
