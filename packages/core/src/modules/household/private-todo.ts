// Private ("Just me") to-dos. A private to-do is only for its owner, the
// person in `assigned_to`: row-level security hides it from everyone else
// (20261107110000_private_rows_rls.sql), and the Assistant's tools follow the
// same rule (apps/web/src/lib/mcp/tool-data.ts). The server refuses a private
// to-do whose owner is someone else, so every change here keeps the owner the
// person making it, and putting someone else on it makes it shared again.

import { assigneesOf, assigneePatch, isAssignedTo, toggleAssignee, type AssigneeFields } from '../../assignees';
import type { HouseholdTask } from '../../types';
import type { TaskUndoPresenterFactory } from './task-list-view';

/** The Who editor's "Just me" choice. Never a real person id. */
export const JUST_ME_ID = 'just-me';

/** What the Who row, the lock and the row menu call a private to-do. */
export const JUST_ME_LABEL = 'Just me';

/** The Who part of a to-do sheet's draft. */
export interface WhoDraft {
  private: boolean;
  assignees: string[];
}

/**
 * One tap in the Who editor. "Just me" turns private on (owner: you) or back
 * off. A person turns private off, then adds or takes off that person as
 * before. `many` is false on a server older than the assignees list.
 */
export function pickWho(draft: WhoDraft, id: string, userId: string | null, many: boolean): WhoDraft {
  const mine = userId ? [userId] : [];
  if (id === JUST_ME_ID) return draft.private ? { private: false, assignees: mine } : { private: true, assignees: mine };
  if (!id) return { private: false, assignees: [] };
  const from = draft.private ? [] : draft.assignees;
  const assignees = many ? toggleAssignee(from, id) : from[0] === id ? from : [id];
  return { private: false, assignees };
}

/** A title word ("just me") makes the draft private, owned by you. */
export function justMeDraft(userId: string | null): WhoDraft {
  return { private: true, assignees: userId ? [userId] : [] };
}

/** The fields a sheet saves for its Who draft. A private to-do is always yours alone. */
export function whoSaveFields(draft: WhoDraft, userId: string | null, many: boolean) {
  if (draft.private && userId) return { private: true, ...assigneePatch([userId], many) };
  return { private: false, ...assigneePatch(draft.assignees, many) };
}

/** A to-do's row reads as private. */
export function isPrivateTask(task: { private?: boolean | null }): boolean {
  return !!task.private;
}

/**
 * Whether `userId` can switch this to-do between private and shared: a
 * shared one anyone can make theirs, a private one only its owner sees.
 */
export function canTogglePrivate(task: AssigneeFields & { private?: boolean | null }, userId: string | null): boolean {
  if (!userId) return false;
  return !task.private || task.assigned_to == null || task.assigned_to === userId;
}

/**
 * The patch the row's "Just me" switch writes. Making it private makes it
 * yours alone; sharing it keeps you on it.
 */
export function privateTogglePatch(
  task: AssigneeFields & { private?: boolean | null },
  userId: string,
  many: boolean,
): { private: boolean; assigned_to: string | null; assignees?: string[] | null } {
  if (task.private) {
    const people = assigneesOf(task);
    return { private: false, ...assigneePatch(people.length ? people : [userId], many) };
  }
  return { private: true, ...assigneePatch([userId], many) };
}

/**
 * The patch for a new set of people on a to-do. Anyone but the owner on a
 * private to-do makes it shared, since the server would refuse it.
 */
export function assigneesKeepingPrivacy(
  task: { private?: boolean | null },
  ids: readonly string[],
  userId: string | null,
  many: boolean,
): { private?: boolean; assigned_to: string | null; assignees?: string[] | null } {
  const patch = assigneePatch(ids, many);
  if (!task.private) return patch;
  const onlyMe = ids.length === 1 && ids[0] === userId;
  return onlyMe ? patch : { ...patch, private: false };
}

/** What the row menu's switch says for a to-do. */
export function privateToggleLabel(task: { private?: boolean | null }): string {
  return task.private ? 'Share with household' : JUST_ME_LABEL;
}

/** The Undo note after the switch: "Only you can see "Book dentist"". */
export function privateToggleNote(title: string, nowPrivate: boolean): string {
  return nowPrivate ? `Only you can see "${title}"` : `"${title}" is shared with your household`;
}

/** The default for a new to-do: the person's setting, shared when unset or on an older server. */
export function newTaskStartsPrivate(setting: boolean | null | undefined, serverHasSetting: boolean): boolean {
  return serverHasSetting && setting === true;
}

/** The fields the switch changes, as they were: what its Undo writes back. */
export function privateToggleRevert(task: AssigneeFields & { private?: boolean | null }): {
  private: boolean;
  assigned_to: string | null;
  assignees?: string[] | null;
} {
  return {
    private: !!task.private,
    assigned_to: task.assigned_to ?? null,
    ...(task.assignees !== undefined ? { assignees: task.assignees } : {}),
  };
}

/** Whether a row's server keeps the assignees list: its rows carry the field. */
export function rowHasAssigneeList(task: AssigneeFields): boolean {
  return task.assignees !== undefined;
}

/**
 * The row's "Just me" switch with an Undo pill, bound to each app's presenter
 * (web and phone undo-toast). Skips a to-do the person can't switch.
 */
export function createTaskPrivacyToggle(
  createPresenter: TaskUndoPresenterFactory,
  apply: (id: string, patch: Partial<HouseholdTask>) => void,
) {
  const presenter = createPresenter({
    message: (count, latest) => (count === 1 ? privateToggleNote(latest.title, !latest.private) : `${count} to-dos changed`),
    apply,
  });
  return (task: HouseholdTask, userId: string) => {
    if (!canTogglePrivate(task, userId)) return;
    presenter.run(task, privateTogglePatch(task, userId, rowHasAssigneeList(task)));
  };
}

/** The patch for moving a to-do to one person, or nobody, keeping the privacy rule. */
export function reassignTaskPatch(task: HouseholdTask, userId: string | null, currentUserId: string | null) {
  return assigneesKeepingPrivacy(task, userId ? [userId] : [], currentUserId, rowHasAssigneeList(task));
}

/**
 * Whether a to-do the Assistant adds is "Just me". What the person asked for
 * wins. Otherwise a to-do only for them, asked for in their own chat or by
 * voice ("remind me to..."), is theirs alone; in the household's shared chat
 * it stays shared, as does one for anyone else.
 */
export function assistantTaskIsPrivate(opts: {
  asked: boolean | undefined;
  shared: boolean;
  assignees: readonly string[] | null | undefined;
  userId: string;
}): boolean {
  if (opts.asked !== undefined) return opts.asked;
  if (opts.shared) return false;
  return (opts.assignees ?? []).every((id) => id === opts.userId);
}

/** The Tasks list's people filter: everything, what is yours, or only your Just me to-dos. */
export type TaskWhoFilter = 'all' | 'mine' | 'private';

export const TASK_WHO_FILTERS: readonly { value: TaskWhoFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mine', label: 'Mine' },
  { value: 'private', label: 'Private' },
];

/**
 * The to-dos a people filter keeps. Private ones on screen are always yours.
 * "All" hands back the same array, so a memo keyed on the result keeps it: don't edit the result in place.
 */
export function filterTasksByWho<T extends HouseholdTask>(tasks: readonly T[], filter: TaskWhoFilter, userId: string | null): T[] {
  if (filter === 'mine') return tasks.filter((t) => isAssignedTo(t, userId));
  if (filter === 'private') return tasks.filter((t) => !!t.private);
  return tasks as T[];
}
