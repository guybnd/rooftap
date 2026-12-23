// Waiting on (HOUP-837): a to-do or an insurance policy can wait on someone,
// a contact or a typed name, from a date. A waiting to-do leaves the overdue
// count and sits in "Waiting on others" at the top of To-dos, longest wait
// first. Both apps and the Assistant's tools read these helpers.

import { compareStrings } from './sort';

/** The Waiting on fields a to-do and a policy share. */
export interface WaitingFields {
  waiting_on_contact_id?: string | null;
  waiting_on_name?: string | null;
  waiting_since?: string | null;
}

/** The contact a Waiting on note points at, as far as the reader can see it. */
export interface WaitingContact {
  name: string;
  role?: string | null;
}

/** Whether the item is waiting on someone. */
export function isWaiting(item: WaitingFields | null | undefined): boolean {
  return !!item?.waiting_since;
}

/** Whole days since the wait began (0 on the first day). */
export function waitingDays(since: string, now: Date = new Date()): number {
  // Calendar days on the device's clock, as the mock counts: since Dec 2 reads
  // "9 days" all of Dec 11.
  const began = new Date(since);
  if (!Number.isFinite(began.getTime())) return 0;
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.max(0, Math.round((day(now) - day(began)) / 86_400_000));
}

/** "today", "1 day", "9 days". */
export function waitingDaysLabel(days: number): string {
  if (days <= 0) return 'today';
  return days === 1 ? '1 day' : `${days} days`;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name.trim();
}

/**
 * Who the item waits on: `short` for a sticker ("Mira"), `full` for the row
 * ("Mira, broker"). A contact the reader cannot see reads "Someone".
 */
export function waitingWho(item: WaitingFields, contact: WaitingContact | null | undefined): { short: string; full: string } {
  if (item.waiting_on_contact_id) {
    if (!contact) return { short: 'Someone', full: 'Someone' };
    const short = firstName(contact.name);
    const role = contact.role?.trim().split(/\s+/).pop()?.toLowerCase();
    return { short, full: role ? `${short}, ${role}` : short };
  }
  const typed = item.waiting_on_name?.trim();
  return typed ? { short: typed, full: typed } : { short: 'Someone', full: 'Someone' };
}

/** The Waiting on row's value: "Mira, broker · 9 days". */
export function waitingRowValue(item: WaitingFields, contact: WaitingContact | null | undefined, now: Date = new Date()): string | null {
  if (!item.waiting_since) return null;
  return `${waitingWho(item, contact).full} · ${waitingDaysLabel(waitingDays(item.waiting_since, now))}`;
}

/** The sticker on a waiting to-do's row: "Waiting on Mira · 9 days". */
export function waitingStickerLabel(item: WaitingFields, contact: WaitingContact | null | undefined, now: Date = new Date()): string | null {
  if (!item.waiting_since) return null;
  return `Waiting on ${waitingWho(item, contact).short} · ${waitingDaysLabel(waitingDays(item.waiting_since, now))}`;
}

/** Longest wait first; ties by title. */
export function sortByWaited<T extends WaitingFields & { title?: string | null }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => compareStrings(a.waiting_since ?? '', b.waiting_since ?? '') || compareStrings(a.title ?? '', b.title ?? '')
  );
}

/** The patch that starts a wait on a contact or a typed name, from now. Keeps the start date when only the person changes. */
export function waitingPatch(
  item: WaitingFields,
  who: { contactId: string } | { name: string },
  now: Date = new Date()
): Required<WaitingFields> {
  const since = item.waiting_since ?? now.toISOString();
  return 'contactId' in who
    ? { waiting_on_contact_id: who.contactId, waiting_on_name: null, waiting_since: since }
    : { waiting_on_contact_id: null, waiting_on_name: who.name.trim() || null, waiting_since: since };
}

/** The patch that ends a wait. */
export const CLEAR_WAITING: Required<WaitingFields> = { waiting_on_contact_id: null, waiting_on_name: null, waiting_since: null };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A waiting to-do's past due day, without the overdue alarm (mock 3 B): "Was due Dec 5". */
export function wasDueLabel(dueDate: string): string {
  const [, m, d] = dueDate.split('-').map(Number);
  return `Was due ${MONTHS[(m ?? 1) - 1]} ${d}`;
}

/** The comments table behind each kind of item. */
export const UPDATES_TABLE = {
  household_task: { table: 'household_task_comments', fkColumn: 'household_task_id' },
  insurance_policy: { table: 'insurance_policy_comments', fkColumn: 'insurance_policy_id' },
} as const;
