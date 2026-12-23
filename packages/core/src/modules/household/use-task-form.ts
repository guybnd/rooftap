'use client';

// The to-do sheet's logic, for both apps' sheets (web app/tasks/
// household-task-modal.tsx, phone features/tasks/household-task-modal.tsx):
// where the form starts, the words in the title that set Due, Time and Who,
// the moves under the title, and the row each way out of the sheet saves.
// The sheets keep only their parts and pictures.

import { useMemo, useRef, useState } from 'react';
import type { GroupMember, HouseholdTask } from '../../types';
import { assigneesOf, peopleLabel } from '../../assignees';
import { TASK_SNOOZE_PRESETS, taskSnoozePatch, todayISO } from '../../date-utils';
import { useStoreHelpers } from '../../data/create-group-store';
import { mergeEdit } from '../../data/edited-row';
import { envRandomUUID } from '../../data/store-environment';
import { householdTasks$ } from '../../data/stores/household-tasks-store';
import { useRows } from '../../data/use-rows';
import { useItemForm } from '../../hooks/use-item-form';
import { useToday } from '../../hooks/use-today';
import { memberLabel, type MemberProfiles } from '../../household-people';
import { dueValueLabel, itemSheetDrafts, itemTitleError, matchTitleWords, personFirstName, stripTitleWords, type TitleMatch } from '../../item-sheet';
import { useModules } from '../../modules-store';
import { isWaiting } from '../../waiting-on';
import { repeatAnchorPatch } from './household-tasks';
import { JUST_ME_ID, JUST_ME_LABEL, justMeDraft, newTaskStartsPrivate, pickWho, whoSaveFields } from './private-todo';
import { saveTaskDone } from './set-task-done';
import { repeatFollowDue, repeatSaveFields, taskRepeatFields, type TaskRepeatFields } from './repeat-editor';
import type { TaskDraft, TaskPriority } from './task-parts';

const DRAFT_KEY = 'household-task';

export type TaskSnoozeLength = (typeof TASK_SNOOZE_PRESETS)[number]['dur'];

/** A move under the title; each app adds its picture. */
export interface TaskSheetMove {
  id: 'done' | 'tomorrow' | 'later' | 'comment';
  label: string;
  kind: 'done' | 'tomorrow' | 'more' | 'comment';
  onPress: () => void;
}

export interface TaskFormInput {
  open: boolean;
  /** Edit this one; omit to add. */
  task?: HouseholdTask;
  groupId: string;
  currentUserId: string | null;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  /** The person's Task default: new to-dos start as Just me. */
  defaultPrivate: boolean | null | undefined;
  /** What a new to-do starts with, from search or a calendar slot. Ignored when editing. */
  title?: string;
  dueDate?: string;
  dueTime?: string;
  onClose: () => void;
  onSave: (task: HouseholdTask) => void;
  /** After Done or Mark not done, which save themselves (the web's tab badge listens). */
  onDone?: () => void;
}

export function useTaskForm(input: TaskFormInput) {
  const { open, task, groupId, currentUserId, groupMembers, memberProfiles, onClose, onSave } = input;
  const modules = useModules();
  const rules = modules.server('tasks.repeat-rules');
  // Several people needs the assignees list; an older server keeps one.
  const many = modules.server('household.assignees');
  const startPrivate = newTaskStartsPrivate(input.defaultPrivate, modules.server('tasks.default-private'));
  const today = useToday();
  // A snooze moves Due without detaching a moving template, as every snooze does.
  const snoozedDue = useRef<string | null>(null);

  const { form: sheet, start, set, update, tried, nudge, refuse } = useItemForm(open, () => ({
    draft: startDraft(),
    // Title words a person overrode by hand: they stay text.
    ignored: [] as string[],
    // The sheet holds the to-do as it opened: a checklist added here is kept
    // by id, so the row shows it and the save on close keeps the link.
    checklistId: task?.linked_checklist_id ?? null,
    // The open row, so a move under the title can open one.
    openRow: null as string | null,
  }));
  const draft = sheet.draft;
  const change = (next: (draft: TaskDraft) => TaskDraft) => update((s) => ({ ...s, draft: next(s.draft) }));

  function startDraft(): TaskDraft {
    snoozedDue.current = null;
    if (task) {
      return {
        title: task.title,
        dueDate: task.due_date ?? '',
        // Postgres `time` reads HH:MM:SS; the form keeps HH:MM. '' is any time.
        dueTime: task.due_time?.slice(0, 5) ?? '',
        priority: (task.priority ?? 'medium') as TaskPriority,
        // An edited to-do that is for anyone stays that way.
        assignees: assigneesOf(task),
        private: !!task.private,
        repeat: taskRepeatFields({ ...task, recurrence_days: task.recurrence_days ?? null }),
        notes: task.notes ?? '',
      };
    }
    // A blank add picks up the draft that a closed one kept.
    const prefilled = input.title != null || input.dueDate != null || input.dueTime != null;
    const kept = prefilled ? undefined : itemSheetDrafts.get<TaskDraft>(DRAFT_KEY);
    return (
      kept ?? {
        title: input.title ?? '',
        // A new to-do starts due today, for whoever opened it.
        dueDate: input.dueDate || todayISO(),
        dueTime: input.dueTime ?? '',
        priority: 'medium',
        assignees: currentUserId ? [currentUserId] : [],
        private: startPrivate && !!currentUserId,
        repeat: { recurrence_days: null },
        notes: '',
      }
    );
  }

  // The to-do as it is now: a tick in the checklist here can mark it done or
  // reopen it, so the save on close starts from this, not the opening copy.
  const live = useRows<HouseholdTask>(householdTasks$(groupId), (r) => r.id === task?.id)[0] ?? task;
  const { patchRow } = useStoreHelpers(householdTasks$(groupId), currentUserId);

  // ── Title words (Hearth 13.14) ──
  // A date, time or "@sam" in the title sets Due, Time or Who while it stays
  // in the title, lit, and saving takes it out. Picking that field by hand
  // turns the word back into plain text.
  const names = useMemo(
    () => groupMembers.map((m) => ({ id: m.user_id, name: personFirstName(memberLabel(m.user_id, memberProfiles)) })),
    [groupMembers, memberProfiles],
  );
  const words = draft.title !== start.draft.title ? matchTitleWords(draft.title, { today, people: names, ignore: sheet.ignored, justMe: !!currentUserId }) : [];
  // What the rows and chips show: the draft with the title's words applied.
  const view = words.reduce<TaskDraft>(
    (d, w) => {
      if (w.kind === 'due') return { ...d, dueDate: w.value, repeat: repeatFollowDue(d.repeat, d.dueDate || null, w.value, today, rules) };
      if (w.kind === 'time') return { ...d, dueTime: w.value, dueDate: d.dueDate || today };
      if (w.kind === 'private') return { ...d, ...justMeDraft(currentUserId) };
      const others = d.private ? [] : d.assignees;
      return { ...d, private: false, assignees: others.includes(w.value) ? others : many ? [...others, w.value] : [w.value] };
    },
    words.length ? { ...draft, title: stripTitleWords(draft.title, words) } : draft,
  );
  const lit = (...kinds: TitleMatch['kind'][]) => words.some((w) => kinds.includes(w.kind));
  /** Changes fields by hand: the title's words for them go back to plain text. */
  const pick = (kinds: TitleMatch['kind'][], fields: Partial<TaskDraft>) => {
    const raws = words.filter((w) => kinds.includes(w.kind)).map((w) => w.raw.toLowerCase());
    update((s) => ({ ...s, ignored: [...s.ignored, ...raws], draft: { ...s.draft, ...fields } }));
  };

  // Moving the date keeps a picked repeat on the same pattern ("Weekly on
  // Sunday" becomes "Weekly on Monday"); a custom rule stays as it is.
  // Clearing the date clears the time too.
  const setDue = (next: string) =>
    pick(['due'], {
      dueDate: next,
      dueTime: next ? view.dueTime : '',
      repeat: repeatFollowDue(view.repeat, view.dueDate || null, next || null, today, rules),
    });
  /** Due and Time after a snooze; the repeat rule stays as it is. */
  const snoozed = (d: TaskDraft, length: TaskSnoozeLength): Pick<TaskDraft, 'dueDate' | 'dueTime'> => {
    const patch = taskSnoozePatch({ due_date: d.dueDate || null, due_time: d.dueTime || null }, length, today);
    const dueDate = patch.due_date ?? (d.dueDate || today);
    snoozedDue.current = dueDate;
    return { dueDate, dueTime: patch.due_time ?? d.dueTime };
  };

  // ── Saving ──
  const build = (d: TaskDraft): HouseholdTask => {
    const row = rowOf(d, sheet.checklistId);
    if (!task) return row;
    // Who, the date and the repeat each make sense only as a set.
    return mergeEdit(live ?? task, rowOf(start.draft, start.checklistId), row, [
      ['private', 'assigned_to', 'assignees'],
      ['due_date', 'due_time'],
      ['recurrence_days', 'repeat_rule'],
    ]);
  };
  const rowOf = (d: TaskDraft, checklistId: string | null): HouseholdTask => {
    // A repeating to-do with no date starts on its rule's first day.
    const { due_date, ...repeat } = repeatSaveFields(d.repeat, d.dueDate || null, today);
    const fields = {
      title: d.title.trim(),
      due_date,
      due_time: due_date ? d.dueTime || null : null,
      priority: d.priority,
      ...whoSaveFields(d, currentUserId, many),
      ...repeat,
      notes: d.notes.trim() || null,
    };
    if (task) {
      // Leaves its moving template when the date changed by hand.
      const detach = !!task.template_key && task.offset_days != null && due_date !== task.due_date && due_date !== snoozedDue.current;
      const linked = checklistId !== (task.linked_checklist_id ?? null) ? { linked_checklist_id: checklistId } : {};
      const anchor = repeatAnchorPatch(live ?? task, due_date, due_date === snoozedDue.current ? 'snoozed' : 'picked');
      return { ...(live ?? task), ...fields, ...linked, ...anchor, ...(detach ? { template_key: null, offset_days: null } : {}) };
    }
    // The id lets the caller show the row at once; null times mark it new for the store.
    return {
      id: envRandomUUID(),
      group_id: groupId,
      ...fields,
      done: false,
      completed_at: null,
      template_key: null,
      offset_days: null,
      sort_order: 0,
      deleted: false,
      created_at: null as unknown as string,
      updated_at: null as unknown as string,
    };
  };
  /** What an edit saves: an emptied title keeps the old one. */
  const edited = () => (view.title.trim() || !task ? view : { ...view, title: task.title });

  /** Add, or the save an edit makes as it closes. The title's words leave it. */
  const submit = () => {
    if (task) {
      if (JSON.stringify(edited()) === JSON.stringify(start.draft)) onClose();
      else onSave(build(edited()));
      return;
    }
    if (!view.title.trim()) {
      refuse();
      return;
    }
    itemSheetDrafts.clear(DRAFT_KEY);
    onSave(build(view));
  };

  /** Closing an add: typing is never lost to a stray swipe, the draft waits for the next add. */
  const closeAdd = () => {
    if (!draft.title.trim()) itemSheetDrafts.clear(DRAFT_KEY);
    else if (JSON.stringify(draft) !== JSON.stringify(start.draft)) itemSheetDrafts.set(DRAFT_KEY, draft);
    onClose();
  };

  // Each of these keeps the edits made here, and closes the sheet as a save does.
  // A tick is saved here, not through onSave: a screen may save later than it closes, and that would undo it.
  const finish = (done: boolean) => {
    if (!task) return;
    saveTaskDone(build(edited()), done);
    input.onDone?.();
    onClose();
  };
  const markDone = () => finish(true);
  const markNotDone = () => finish(false);
  const moveToTomorrow = () => {
    const d = edited();
    onSave(build({ ...d, ...snoozed(d, '1d') }));
  };

  const setOpenRow = (openRow: string | null) => set({ openRow });
  // The moves under the title (Guy's pick S3, HOUP-926).
  const comment: TaskSheetMove = { id: 'comment', label: 'Comment', kind: 'comment', onPress: () => setOpenRow('updates') };
  const moves: TaskSheetMove[] = !task
    ? []
    : live?.done
      ? [comment]
      : [
          { id: 'done', label: 'Done', kind: 'done', onPress: markDone },
          { id: 'tomorrow', label: 'Tomorrow', kind: 'tomorrow', onPress: moveToTomorrow },
          { id: 'later', label: 'Later', kind: 'more', onPress: () => setOpenRow('snooze') },
          comment,
        ];

  return {
    today,
    /** The server keeps calendar repeat rules. */
    rules,
    /** Who takes several people. */
    many,
    /** The to-do as it is now, not as it opened. */
    live,
    patchRow,
    /** As typed: the title field, priority and notes. */
    draft,
    /** With the title's words applied: every other field. */
    view,
    words,
    lit,
    titleError: itemTitleError(draft.title, tried),
    nudge,
    set: (fields: Partial<TaskDraft>) => change((d) => ({ ...d, ...fields })),
    dueLabel: dueValueLabel(view.dueDate, today, isWaiting(live)),
    setDue,
    setTime: (dueTime: string) => pick(['time'], { dueTime, dueDate: view.dueDate }),
    // A repeat picked while a date word is lit keeps that date.
    setRepeat: (repeat: TaskRepeatFields) => change((d) => ({ ...d, repeat, dueDate: view.dueDate })),
    /** The people Who offers after "Just me" and "Anyone". */
    names,
    who: view.private ? [JUST_ME_ID] : view.assignees,
    whoLabel: view.private ? JUST_ME_LABEL : peopleLabel(view.assignees.map((id) => personFirstName(memberLabel(id, memberProfiles))), 'Anyone'),
    whoSet: view.private || view.assignees.length > 0,
    pickWho: (id: string) => pick(['who', 'private'], pickWho(view, id, currentUserId, many)),
    snooze: (length: TaskSnoozeLength) => pick(['due', 'time'], snoozed(view, length)),
    openRow: sheet.openRow,
    setOpenRow,
    checklistId: sheet.checklistId,
    setChecklistId: (checklistId: string | null) => set({ checklistId }),
    moves,
    markNotDone,
    submit,
    closeAdd,
  };
}
