// Which module a household task belongs to (.docs/modules.md, section 9).
// Reminders are stored as household_tasks but belong to the module that wrote
// them (reminder-sources.ts), such as Costs, Documents or Insurance: with Tasks off they still show on the hub and still
// notify, opening the bill or document side instead of /tasks; with their own
// module off they go, even while Tasks is on. Every other task belongs to
// Tasks. The notify-* edge functions apply the same rules through their Deno
// twin, supabase/functions/_shared/module-rules.ts (task-modules.test.ts keeps
// the two in step).

import { parseReminderKey } from './reminders';
import { REMINDER_OWNERS, reminderOwnerSource, reminderSourceOf, type ReminderOwner, type ReminderVisibility } from './reminder-sources';
import type { ModuleId } from './modules';

export type { ReminderOwner, ReminderVisibility };

export function isReminderOwner(id: string): id is ReminderOwner {
  return (REMINDER_OWNERS as readonly string[]).includes(id);
}

/** The section a reminder owner's rows wear (Home care lives in Home Setup). */
export function reminderOwnerSection(owner: ReminderOwner): string {
  return reminderOwnerSource(owner).section ?? owner;
}

/** Where a reminder opens in the module that wrote it: the item itself where that screen can open one. Null for a plain to-do. */
export function reminderHref(task: { template_key: string | null }): string | null {
  const parsed = parseReminderKey(task.template_key);
  if (!parsed) return null;
  const { href, itemParam } = reminderSourceOf(parsed.kind);
  return href ? (itemParam ? `${href}?${itemParam}=${parsed.originId}` : href) : null;
}

/** The module a task belongs to. */
export function taskOwnerModule(task: { template_key: string | null }): ModuleId {
  const parsed = parseReminderKey(task.template_key);
  if (!parsed) return 'household';
  const source = reminderSourceOf(parsed.kind);
  return source.href ? source.module : 'household';
}

/**
 * The "from Costs" link on a reminder's row in Tasks: the item itself where
 * the screen can open one. Null for a plain to-do, and while its module is off.
 */
export function taskReminderOrigin(
  task: { template_key: string | null },
  enabled: ReadonlySet<string>,
): { label: string; href: string } | null {
  const parsed = parseReminderKey(task.template_key);
  if (!parsed) return null;
  const { label, module } = reminderSourceOf(parsed.kind);
  const href = reminderHref(task);
  return href && enabled.has(module) ? { label, href } : null;
}

/** A to-do from the moving list: the only ones placed by days from the move. Any other template_key is a reminder's. */
export function isMovingListTask(task: { template_key: string | null; offset_days?: number | null }): boolean {
  return !!task.template_key && task.offset_days != null;
}

/** Whether a task exists for this household: its owning module is on. */
export function isTaskOwnerEnabled(task: { template_key: string | null }, enabled: ReadonlySet<string>): boolean {
  return enabled.has(taskOwnerModule(task));
}

/**
 * Where a task opens from outside the Tasks list (a push, the hub): the task
 * itself while Tasks is on, otherwise its place in the owning module. Null when
 * the task has nowhere to open (its owner is off).
 */
export function taskOpenHref(
  task: { id: string; template_key: string | null },
  enabled: ReadonlySet<string>,
): string | null {
  if (enabled.has('household')) return `/tasks?focus=${task.id}`;
  const owner = taskOwnerModule(task);
  if (!enabled.has(owner)) return null;
  return reminderHref(task);
}

/**
 * Whether any bill or document reminder can show for owners that are visible:
 * the hub agenda stays up for these with Tasks hidden, and goes when there
 * are none rather than sitting empty.
 */
export function hasVisibleReminders(
  tasks: readonly { template_key: string | null; deleted?: boolean }[],
  visible: Partial<Record<ReminderOwner, boolean>>,
): boolean {
  return tasks.some((t) => {
    if (t.deleted) return false;
    const owner = taskOwnerModule(t);
    return isReminderOwner(owner) && visible[owner] === true;
  });
}

/**
 * Whether Google Calendar push may carry this item for a household: the
 * Google Calendar module is on, and the item's own module is (a task's owner,
 * Home Search for a viewing). calendar-push and calendar-sync apply the same
 * rule through the Deno twin, so switching a module off also takes its items
 * back out of members' Rooftap calendars on the next push or reconcile.
 */
export function isGoogleCalendarPushEnabled(
  entityType: 'task' | 'appointment',
  task: { template_key: string | null } | null,
  enabled: ReadonlySet<string>,
): boolean {
  if (!enabled.has('google-calendar')) return false;
  if (entityType === 'appointment') return enabled.has('search');
  return task ? isTaskOwnerEnabled(task, enabled) : false;
}
