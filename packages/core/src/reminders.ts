// FLUX-116: unified expiry-reminder engine. One place that maps an "origin"
// (a cost, a document, a tracked item) to a household_task via a stable
// template_key, so reminders are created/updated/removed idempotently and can be
// found again to surface an "Open reminder" link on the origin. Generalised from
// the original cost-only cost-reminders.ts (which now delegates here).

import type { SupabaseClient } from '@supabase/supabase-js';
import { readAllRows } from './data/read-all-rows';
import { addDaysISO, todayISO } from './date-utils';

export const REMINDER_LEAD_DAYS = 14;

export type ReminderOriginKind = 'cost' | 'document' | 'tracked_item' | 'lease' | 'care';

const PREFIX: Record<ReminderOriginKind, string> = {
  cost: 'cost-reminder',
  document: 'doc-reminder',
  tracked_item: 'tracked-item-reminder',
  lease: 'lease-reminder',
  // Home care jobs: the database keeps these in step (20261023120000_home_care.sql).
  care: 'care-reminder',
};

const KIND_BY_PREFIX: Record<string, ReminderOriginKind> = {
  'cost-reminder': 'cost',
  'doc-reminder': 'document',
  'tracked-item-reminder': 'tracked_item',
  'lease-reminder': 'lease',
  'care-reminder': 'care',
};

/** Stable template_key for a reminder: `<prefix>:<originId>:<sub>` (sub e.g. expiry|contract|discount). */
export function reminderKey(kind: ReminderOriginKind, originId: string, sub = 'expiry'): string {
  return `${PREFIX[kind]}:${originId}:${sub}`;
}

/** Reverse a template_key into its origin, or null if it isn't a reminder key. */
export function parseReminderKey(
  templateKey: string | null
): { kind: ReminderOriginKind; originId: string; sub: string } | null {
  if (!templateKey) return null;
  const idx = templateKey.indexOf(':');
  if (idx < 0) return null;
  const prefix = templateKey.slice(0, idx);
  const kind = KIND_BY_PREFIX[prefix];
  if (!kind) return null;
  const rest = templateKey.slice(idx + 1);
  const lastColon = rest.lastIndexOf(':');
  if (lastColon < 0) return null;
  return { kind, originId: rest.slice(0, lastColon), sub: rest.slice(lastColon + 1) };
}

/** The reminder due date: REMINDER_LEAD_DAYS before expiry, or today if that's past. */
// Plain YYYY-MM-DD strings compare in date order. The old Date version
// clamped to local midnight and then read the UTC day, so east of UTC the
// "today" it returned was yesterday (HOUP-866).
export function reminderLeadDate(expiryISO: string, today = todayISO()): string {
  const lead = addDaysISO(expiryISO.slice(0, 10), -REMINDER_LEAD_DAYS);
  return lead < today ? today : lead;
}

export interface SyncReminderArgs {
  groupId: string;
  templateKey: string;
  /** Expiry date (YYYY-MM-DD). Null/empty removes the reminder. */
  date: string | null;
  title: string;
  assignedTo?: string | null;
  notes?: string;
  /** When true, use `date` as the due date directly (manual reminder), not lead-adjusted. */
  dueOnDate?: boolean;
}

/**
 * Create / update / remove a single reminder task to match an origin's date.
 * Idempotent via `templateKey`. Returns the task id (or null when removed).
 */
export async function syncReminder(
  supabase: SupabaseClient,
  { groupId, templateKey, date, title, assignedTo = null, notes, dueOnDate = false }: SyncReminderArgs
): Promise<string | null> {
  const { data: existing } = await supabase
    .from('household_tasks')
    .select('id')
    .eq('group_id', groupId)
    .eq('template_key', templateKey)
    .maybeSingle();

  if (!date) {
    if (existing) await supabase.from('household_tasks').delete().eq('id', existing.id);
    return null;
  }

  const due_date = dueOnDate ? date : reminderLeadDate(date);

  if (existing) {
    await supabase
      .from('household_tasks')
      .update({ title, due_date, assigned_to: assignedTo, notes: notes ?? null })
      .eq('id', existing.id);
    return existing.id as string;
  }

  const { data: inserted } = await supabase
    .from('household_tasks')
    .insert({
      group_id: groupId,
      title,
      due_date,
      recurrence_days: null,
      done: false,
      assigned_to: assignedTo,
      private: false,
      template_key: templateKey,
      notes: notes ?? null,
      sort_order: 0,
    })
    .select('id')
    .single();
  return (inserted?.id as string) ?? null;
}

/** Manually create a reminder if one doesn't already exist (fallback for items without an expiry). */
export async function createManualReminder(
  supabase: SupabaseClient,
  { groupId, templateKey, title, dueDate = null, assignedTo = null, notes }: {
    groupId: string; templateKey: string; title: string;
    dueDate?: string | null; assignedTo?: string | null; notes?: string;
  }
): Promise<string | null> {
  const existing = await findReminderTaskId(supabase, groupId, templateKey);
  if (existing) return existing;
  const { data } = await supabase
    .from('household_tasks')
    .insert({
      group_id: groupId, title, due_date: dueDate, recurrence_days: null, done: false,
      assigned_to: assignedTo, private: false, template_key: templateKey, notes: notes ?? null, sort_order: 0,
    })
    .select('id')
    .single();
  return (data?.id as string) ?? null;
}

/** Find the id of the reminder task for a template_key, or null if none exists. */
export async function findReminderTaskId(
  supabase: SupabaseClient,
  groupId: string,
  templateKey: string
): Promise<string | null> {
  const { data } = await supabase
    .from('household_tasks')
    .select('id')
    .eq('group_id', groupId)
    .eq('template_key', templateKey)
    .maybeSingle();
  return (data?.id as string) ?? null;
}

/** Delete reminders by template_key (e.g. when the origin is deleted). */
export async function deleteReminders(
  supabase: SupabaseClient,
  groupId: string,
  templateKeys: string[]
): Promise<void> {
  if (templateKeys.length === 0) return;
  await supabase
    .from('household_tasks')
    .delete()
    .eq('group_id', groupId)
    .in('template_key', templateKeys);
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

/** Auto-sync a document's expiry reminder. Removes it when expiry is cleared. */
export async function syncDocumentReminder(
  supabase: SupabaseClient,
  doc: { id: string; groupId: string; name: string; expiryDate: string | null; assignedTo?: string | null }
): Promise<string | null> {
  return syncReminder(supabase, {
    groupId: doc.groupId,
    templateKey: reminderKey('document', doc.id, 'expiry'),
    date: doc.expiryDate,
    title: documentReminderTitle(doc.name),
    assignedTo: doc.assignedTo ?? null,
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

/** The household's document reminder to-dos (id and template key), for documentReminderMap. HOUP-908. */
export async function listDocumentReminderTasks(
  supabase: SupabaseClient,
  groupId: string,
): Promise<{ id: string; template_key: string | null }[]> {
  const { data } = await readAllRows<{ id: string; template_key: string | null }>(() =>
    supabase.from('household_tasks').select('id, template_key').eq('group_id', groupId).like('template_key', 'doc-reminder:%'),
  );
  return data ?? [];
}
