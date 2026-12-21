'use client';

// The to-do sheet on web, on the shared ItemSheet (Hearth §7): adding opens
// the quick line (title, Due and Who chips, More for the rest); editing opens
// the list and saves as it closes. Phone twin:
// apps/mobile/src/features/tasks/household-task-modal.tsx.
//
// Every way into a to-do opens this sheet: a tap, a hold on its row, search,
// the calendar (HOUP-741). Editing also offers what the old hold menu had:
// Snooze, Checklist, Comments and Mark not done (Just me lives in Who).
//
// FLUX-150: the sheet never calls Supabase. It builds the task and calls
// onSave/onDelete; the parent routes writes through the Legend store.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  CalendarDays,
  Check,
  Clock,
  CornerUpRight,
  Flag,
  ListTodo,
  MessageSquare,
  Repeat,
  RotateCcw,
  StickyNote,
} from "@/components/ui/icons";
import {
  applyTaskCompletion,
  completion,
  TASK_SNOOZE_PRESETS,
  taskSnoozePatch,
  useAddChecklistToTask,
  useLinkedChecklist,
  useRows,
  useStoreHelpers,
  householdTasks$,
  dueValueLabel,
  isWaiting,
  itemSheetDrafts,
  itemTitleError,
  matchTitleWords,
  stripTitleWords,
  personFirstName,
  repeatFollowDue,
  repeatSaveFields,
  repeatValueLabel,
  timeValueLabel,
  todayISO,
  useModules,
  assigneesOf,
  peopleLabel,
  JUST_ME_ID,
  JUST_ME_LABEL,
  justMeDraft,
  newTaskStartsPrivate,
  pickWho as pickWhoDraft,
  whoSaveFields,
  type HouseholdTask,
  type TaskRepeatFields,
  type TitleMatch,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { memberLabel } from '../setup/member-label';
import { Avatar, AvatarStack } from '../setup/assignee-picker';
import {
  ChoiceChips,
  DueEditor,
  ItemSheet,
  AnyoneFace,
  JustMeFace,
  PeoplePicker,
  PropertyGroup,
  PropertyIcon,
  PropertyRow,
  PropertyRows,
  PropertyDetailText,
  TimeEditor,
  useClosePropertyRow,
  type ItemSheetQuickField,
  type PersonOption,
} from '@/components/ui/item-sheet';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ItemMoves, type ItemMove } from '@/components/ui/item-moves';
import { RepeatField } from './repeat-field';
import { TaskChecklistPanel } from './task-checklist-panel';
import { FilesRow } from '@/components/documents/files-row';
import { ContactRow } from '@/components/contacts/contact-row';
import { UpdatesRow } from '@/components/waiting/updates-row';
import { WaitingOnRow } from '@/components/waiting/waiting-on-row';
import { ListGroup, ListItem } from '@/components/ui/list-item';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet's band wears the section's identity tile.
const HOUSEHOLD_SECTION = { id: 'household', Icon: sectionIconFor('household') };
const DRAFT_KEY = 'household-task';

type Priority = 'low' | 'medium' | 'high';
const PRIORITY_OPTIONS: { value: Priority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Normal' },
  { value: 'high', label: 'High' },
];

interface Draft {
  title: string;
  dueDate: string;
  dueTime: string;
  priority: Priority;
  /** Who it is for, first picked first; [] = anyone. */
  assignees: string[];
  /** "Just me": only you can see it (assignees is then just you). */
  private: boolean;
  repeat: TaskRepeatFields;
  notes: string;
}

interface HouseholdTaskModalProps {
  isOpen: boolean;
  task?: HouseholdTask;
  groupId: string;
  /** Pre-fill the title for new tasks (ignored when `task` is provided). */
  defaultTitle?: string;
  /** Pre-fill the due date for new tasks, YYYY-MM-DD (ignored when `task` is provided). */
  defaultDueDate?: string;
  /** Pre-fill the due time for new tasks, HH:MM wall-clock (ignored when `task` is provided). */
  defaultDueTime?: string;
  onClose: () => void;
  onSave: (task: HouseholdTask) => void;
  onDelete?: (taskId: string) => void;
  /** A comment was added or removed (the Tasks list refreshes its counts). */
  onCommentsChanged?: () => void;
}

export function HouseholdTaskModal({ isOpen, task, groupId, defaultTitle, defaultDueDate, defaultDueTime, onClose, onSave, onDelete, onCommentsChanged }: HouseholdTaskModalProps) {
  const { groupMembers, memberProfiles, currentUserId, userSettings } = useDataCache();
  const modules = useModules();
  const checklistsOn = modules.feature('tasks.checklists');
  const rules = modules.server('tasks.repeat-rules');
  // Several people needs the assignees list; an older server keeps one.
  const assigneeList = modules.server('household.assignees');
  const addPerson = (ids: string[], id: string) => (ids.includes(id) ? ids : assigneeList ? [...ids, id] : [id]);
  // New to-dos start as the person's Task defaults say: shared unless they chose Just me.
  const startPrivate = newTaskStartsPrivate(userSettings?.tasks_default_private, modules.server('tasks.default-private'));
  const today = todayISO();

  const buildInitialForm = useCallback((): Draft => {
    if (task) {
      return {
        title: task.title,
        dueDate: task.due_date ?? '',
        // Postgres `time` returns HH:MM:SS; the form keeps HH:MM. '' = all-day.
        dueTime: task.due_time ? task.due_time.slice(0, 5) : '',
        priority: (task.priority ?? 'medium') as Priority,
        assignees: assigneesOf(task),
        private: !!task.private,
        // repeat_rule rides along only when the task has one, so an older server never sees it.
        repeat: {
          recurrence_days: task.recurrence_days ?? null,
          ...(task.repeat_rule !== undefined ? { repeat_rule: task.repeat_rule } : {}),
        } as TaskRepeatFields,
        notes: task.notes ?? '',
      };
    }
    const prefilled = defaultTitle != null || defaultDueDate != null || defaultDueTime != null;
    const kept = prefilled ? undefined : itemSheetDrafts.get<Draft>(DRAFT_KEY);
    return (
      kept ?? {
        title: defaultTitle ?? '',
        // New tasks default to today, for whoever opened the sheet (FLUX-142).
        dueDate: defaultDueDate || todayISO(),
        dueTime: defaultDueTime ?? '',
        priority: 'medium',
        assignees: currentUserId ? [currentUserId] : [],
        private: startPrivate && !!currentUserId,
        repeat: { recurrence_days: null },
        notes: '',
      }
    );
  }, [task, defaultTitle, defaultDueDate, defaultDueTime, currentUserId, startPrivate]);

  const [form, setForm] = useState<Draft>(buildInitialForm);
  const initial = useRef(form);
  const [attempted, setAttempted] = useState(false);
  const [nudge, setNudge] = useState(0);
  const [ignored, setIgnored] = useState<string[]>([]);
  // The sheet holds the to-do as it opened: a checklist added here is kept
  // by id so the row shows it and the save on close keeps the link.
  const [linkedChecklistId, setLinkedChecklistId] = useState(task?.linked_checklist_id ?? null);
  // The to-do as it is now: a tick in the checklist here can mark it done or
  // reopen it, so the save on close starts from this, not the opening copy.
  const live = useRows<HouseholdTask>(householdTasks$(groupId), (r) => r.id === task?.id)[0];
  const { patchRow, writeRow } = useStoreHelpers(householdTasks$(groupId), currentUserId);
  // The open row, so a move under the title can open one (Later opens Snooze, Comment opens Updates).
  const [openRow, setOpenRow] = useState<string | null>(null);
  // A snooze moves Due without detaching a moving template, as every snooze does.
  const snoozedDue = useRef<string | null>(null);

  // FLUX-186: the instance is reused across opens, so re-seed on every
  // closed-to-open change.
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      const next = buildInitialForm();
      setForm(next);
      initial.current = next;
      setAttempted(false);
      setIgnored([]);
      setLinkedChecklistId(task?.linked_checklist_id ?? null);
      snoozedDue.current = null;
    }
    wasOpen.current = isOpen;
  }, [isOpen, buildInitialForm, task?.linked_checklist_id]);

  const set = (patch: Partial<Draft>) => setForm((f) => ({ ...f, ...patch }));

  // Title words (Hearth §13.14): a date, time or "@sam" in the title sets
  // Due, Time or Who while it stays in the title, lit, and Add takes it out.
  // Picking that field by hand turns the word back into plain text.
  const wordPeople = useMemo(
    () => groupMembers.map((m) => ({ id: m.user_id, name: personFirstName(memberLabel(m.user_id, memberProfiles)) })),
    [groupMembers, memberProfiles]
  );
  const words =
    form.title !== initial.current.title ? matchTitleWords(form.title, { today, people: wordPeople, ignore: ignored, justMe: !!currentUserId }) : [];
  const withWords = (f: Draft): Draft => {
    let next: Draft = words.length ? { ...f, title: stripTitleWords(f.title, words) } : f;
    for (const w of words) {
      if (w.kind === 'due') {
        next = { ...next, dueDate: w.value, repeat: repeatFollowDue(next.repeat, next.dueDate || null, w.value, today, rules) };
      } else if (w.kind === 'time') next = { ...next, dueTime: w.value, dueDate: next.dueDate || today };
      else if (w.kind === 'private') next = { ...next, ...justMeDraft(currentUserId) };
      else next = { ...next, private: false, assignees: addPerson(next.private ? [] : next.assignees, w.value) };
    }
    return next;
  };
  // What the rows and chips show: the form with the title's words applied.
  const view = withWords(form);
  const lit = (kind: TitleMatch['kind']) => words.some((w) => w.kind === kind);
  const keepAsText = (kind: TitleMatch['kind']) => {
    const raws = words.filter((w) => w.kind === kind).map((w) => w.raw.toLowerCase());
    if (raws.length) setIgnored((i) => [...i, ...raws]);
  };
  const pickTime = (dueTime: string) => {
    keepAsText('time');
    setForm((f) => ({ ...f, dueTime, dueDate: view.dueDate }));
  };
  const pickWho = (id: string) => {
    keepAsText('who');
    keepAsText('private');
    setForm((f) => ({ ...f, ...pickWhoDraft(view, id, currentUserId, assigneeList) }));
  };
  // A repeat picked while a date word is lit keeps that date.
  const pickRepeat = (repeat: TaskRepeatFields) => setForm((f) => ({ ...f, repeat, dueDate: view.dueDate }));
  // Moving the date keeps a picked repeat on the same pattern; clearing it clears the time.
  const setDue = (next: string) => {
    keepAsText('due');
    setForm((f) => ({
      ...f,
      dueDate: next,
      dueTime: next ? view.dueTime : '',
      repeat: repeatFollowDue(view.repeat, view.dueDate || null, next || null, today, rules),
    }));
  };

  // Snooze moves Due (and Time for "1 hour") the way every snooze does (core taskSnoozePatch):
  // the repeat rule stays as it is.
  const snooze = (dur: (typeof TASK_SNOOZE_PRESETS)[number]['dur']) => {
    keepAsText('due');
    keepAsText('time');
    const patch = taskSnoozePatch({ due_date: view.dueDate || null, due_time: view.dueTime || null }, dur, today);
    const dueDate = patch.due_date ?? (view.dueDate || today);
    setForm((f) => ({
      ...f,
      dueDate,
      dueTime: patch.due_time ?? view.dueTime,
    }));
    snoozedDue.current = dueDate;
  };

  const build = (f: Draft): HouseholdTask => {
    // A repeating task with no date starts on its rule's first day.
    const { due_date, ...repeat } = repeatSaveFields(f.repeat, f.dueDate || null, todayISO());
    const fields = {
      title: f.title.trim(),
      due_date,
      due_time: due_date ? f.dueTime || null : null,
      ...repeat,
      ...whoSaveFields(f, currentUserId, assigneeList),
      priority: f.priority,
      notes: f.notes.trim() || null,
    };
    if (task?.id) {
      // Detach from the moving template when the date changed by hand (FLUX-142).
      const detach = task.template_key != null && task.offset_days != null && due_date !== task.due_date && due_date !== snoozedDue.current;
      const linked = linkedChecklistId !== (task.linked_checklist_id ?? null) ? { linked_checklist_id: linkedChecklistId } : {};
      return { ...(live ?? task), ...fields, ...linked, ...(detach ? { template_key: null, offset_days: null } : {}) };
    }
    // A stable id lets the parent pin it at once; null timestamps signal INSERT (gotcha 5).
    return {
      id: crypto.randomUUID(),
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

  const submit = () => {
    // The title's words leave it as it saves.
    const final = view;
    if (task) {
      // Editing saves as it closes. An emptied title keeps the old one.
      const f = final.title.trim() ? final : { ...final, title: task.title };
      if (JSON.stringify(f) !== JSON.stringify(initial.current)) onSave(build(f));
      onClose();
      return;
    }
    if (!final.title.trim()) {
      setAttempted(true);
      setNudge((n) => n + 1);
      return;
    }
    itemSheetDrafts.clear(DRAFT_KEY);
    onSave(build(final));
    onClose();
  };

  // A done to-do comes back undone, with any edits made here.
  const markNotDone = () => {
    if (!task) return;
    const f = view.title.trim() ? view : { ...view, title: task.title };
    onSave({ ...build(f), ...applyTaskCompletion(task, false, { nextId: '' }).update });
    onClose();
  };

  // S3 moves under the title (HOUP-926). Done and Tomorrow keep any edits made here and close the sheet.
  const edited = () => (view.title.trim() || !task ? view : { ...view, title: task.title });
  const markDone = () => {
    if (!task) return;
    const row = build(edited());
    const { update, createNextOccurrence } = applyTaskCompletion(row, true, { nextId: crypto.randomUUID() });
    if (createNextOccurrence) writeRow(createNextOccurrence);
    onSave({ ...row, ...update });
    onClose();
  };
  const moveToTomorrow = () => {
    if (!task) return;
    const f = edited();
    const patch = taskSnoozePatch({ due_date: f.dueDate || null, due_time: f.dueTime || null }, '1d', today);
    const dueDate = patch.due_date ?? (f.dueDate || today);
    snoozedDue.current = dueDate;
    onSave(build({ ...f, dueDate, dueTime: patch.due_time ?? f.dueTime }));
    onClose();
  };
  const moves: ItemMove[] = !task
    ? []
    : [
        // The to-do as it is now: a checklist tick in this sheet can finish it.
        ...((live ?? task).done
          ? []
          : [
              { id: 'done', label: 'Done', Icon: Check, kind: 'done' as const, onPress: markDone },
              { id: 'tomorrow', label: 'Tomorrow', Icon: CornerUpRight, kind: 'tomorrow' as const, onPress: moveToTomorrow },
              { id: 'later', label: 'Later', Icon: AlarmClock, kind: 'more' as const, onPress: () => setOpenRow('snooze') },
            ]),
        { id: 'comment', label: 'Comment', Icon: MessageSquare, kind: 'comment' as const, onPress: () => setOpenRow('updates') },
      ];

  const closeAdd = () => {
    // Typing is never lost to a stray Esc or swipe: the draft waits for the next add.
    if (form.title.trim() && JSON.stringify(form) !== JSON.stringify(initial.current)) itemSheetDrafts.set(DRAFT_KEY, form);
    else if (!form.title.trim()) itemSheetDrafts.clear(DRAFT_KEY);
    onClose();
  };

  const people = useMemo<PersonOption[]>(
    () => [
      // Just me needs to know who you are; it sits first so it is one tap away.
      ...(currentUserId ? [{ id: JUST_ME_ID, name: JUST_ME_LABEL, face: <JustMeFace /> }] : []),
      { id: '', name: 'Anyone', face: <AnyoneFace /> },
      ...groupMembers.map((m) => ({
        id: m.user_id,
        name: personFirstName(memberLabel(m.user_id, memberProfiles)),
        face: <Avatar userId={m.user_id} profiles={memberProfiles} size={34} />,
      })),
    ],
    [groupMembers, memberProfiles, currentUserId]
  );
  const whoLabel = view.private ? JUST_ME_LABEL : peopleLabel(
    view.assignees.map((id) => personFirstName(memberLabel(id, memberProfiles))),
    'Anyone'
  );
  const whoFace = (size: number) =>
    view.private ? <JustMeFace size={size} /> : view.assignees.length > 0 ? <AvatarStack ids={view.assignees} profiles={memberProfiles} size={size} max={2} /> : <AnyoneFace size={size} />;
  const whoEditor = <WhoEditor people={people} selected={view.private ? [JUST_ME_ID] : view.assignees} many={assigneeList} onChange={pickWho} />;

  const quickFields: ItemSheetQuickField[] = [
    {
      id: 'due',
      label: dueValueLabel(view.dueDate, today, isWaiting(live ?? task)),
      icon: <CalendarDays className="size-3.5 text-muted-foreground" />,
      set: !!view.dueDate,
      lit: lit('due') || lit('time'),
      trayLabel: 'Due',
      editor: <DueEditor value={view.dueDate} onChange={setDue} />,
    },
    { id: 'who', label: whoLabel, icon: whoFace(18), set: view.private || view.assignees.length > 0, lit: lit('who') || lit('private'), trayLabel: 'Who', editor: whoEditor },
  ];

  const firstNoteLine = form.notes.trim().split('\n')[0];

  return (
    <ItemSheet
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) closeAdd();
      }}
      mode={task ? 'edit' : 'add'}
      section={HOUSEHOLD_SECTION}
      heading={task ? 'To-do' : 'New to-do'}
      caption="Household"
      title={form.title}
      onTitleChange={(title) => set({ title })}
      titleMarks={words}
      titlePlaceholder="What needs doing?"
      titleError={itemTitleError(form.title, attempted)}
      nudge={nudge}
      quickFields={quickFields}
      onSubmit={submit}
      submitLabel="Add to-do"
      onDelete={task && onDelete ? () => { onDelete(task.id); onClose(); } : undefined}
      deleteLabel="Delete to-do"
      deleteConfirmTitle={task ? `Delete "${task.title}"?` : undefined}
      deleteConfirmMessage="This removes it from the list."
      bandExtra={moves.length > 0 ? <ItemMoves moves={moves} /> : undefined}
      closeLabel={moves.length > 0 ? 'Close' : undefined}
    >
      <PropertyRows openId={openRow} onOpenIdChange={setOpenRow}>
        <PropertyGroup>
          <PropertyRow id="due" leading={<PropertyIcon Icon={CalendarDays} />} label="Due" value={dueValueLabel(view.dueDate, today, isWaiting(live ?? task))} valueSet={!!view.dueDate}>
            <DueEditor value={view.dueDate} onChange={setDue} />
          </PropertyRow>
          {view.dueDate && (
            <PropertyRow id="time" leading={<PropertyIcon Icon={Clock} />} label="Time" value={timeValueLabel(view.dueTime)} valueSet={!!view.dueTime}>
              <TimeEditor value={view.dueTime} onChange={(dueTime) => pickTime(dueTime)} />
            </PropertyRow>
          )}
          <PropertyRow id="who" leading={whoFace(28)} label="Who" value={whoLabel} valueSet={view.private || view.assignees.length > 0}>
            {whoEditor}
          </PropertyRow>
          {task && <WaitingOnRow groupId={groupId} kind="household_task" item={live ?? task} owner={(live ?? task).assigned_to} save={(patch) => patchRow(task.id, patch)} />}
          {task && <ContactRow groupId={groupId} entityType="household_task" entityId={task.id} privateItem={task.private} onNavigate={submit} />}
          {task && <FilesRow groupId={groupId} entityType="household_task" entityId={task.id} privateItem={task.private} />}
          <PropertyRow id="repeat" leading={<PropertyIcon Icon={Repeat} />} label="Repeat" value={repeatValueLabel(view.repeat)} valueSet={!!view.repeat.recurrence_days}>
            <RepeatField inline value={view.repeat} dueDate={view.dueDate || null} rules={rules} onChange={pickRepeat} />
          </PropertyRow>
          <PropertyRow
            id="priority"
            leading={<PropertyIcon Icon={Flag} />}
            label="Priority"
            valueSet={form.priority !== 'medium'}
            control={<SegmentedControl options={PRIORITY_OPTIONS} value={form.priority} onChange={(priority) => set({ priority })} size="sm" ariaLabel="Priority" />}
          />
          {/* Snooze has no row of its own any more: the Later move opens it (S3). */}
          {task && !task.done && openRow === 'snooze' && (
            <PropertyRow id="snooze" leading={<PropertyIcon Icon={AlarmClock} />} label="Later" value="Push it later" valueSet={false}>
              <SnoozeEditor onPick={snooze} />
            </PropertyRow>
          )}
          <PropertyRow id="notes" leading={<PropertyIcon Icon={StickyNote} />} label="Notes" value={firstNoteLine || 'None'} valueSet={!!firstNoteLine} detail={<PropertyDetailText>{form.notes.trim()}</PropertyDetailText>}>
            <textarea
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder="Anything to remember"
              aria-label="Notes"
              rows={3}
              autoFocus
              className="field-sizing-content min-h-20 w-full resize-none rounded-xl bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </PropertyRow>
          {task && checklistsOn && (
            <ChecklistRow key={task.id} task={task} currentUserId={currentUserId} checklistId={linkedChecklistId} onAdded={setLinkedChecklistId} />
          )}
          {task && <UpdatesRow kind="household_task" entityId={task.id} waitingSince={(live ?? task).waiting_since} privacy={{ private: (live ?? task).private, owner: (live ?? task).assigned_to }} onChanged={onCommentsChanged} />}
        </PropertyGroup>
        {task?.done && (
          <ListGroup>
            <ListItem asChild>
              <button type="button" onClick={markNotDone} className="flex min-h-[55px] w-full items-center gap-3 font-medium text-foreground">
                <PropertyIcon Icon={RotateCcw} />
                Mark not done
              </button>
            </ListItem>
          </ListGroup>
        )}
      </PropertyRows>
    </ItemSheet>
  );
}

/**
 * Who: faces to tap. Each face adds or takes off a person and the row stays
 * open; Anyone clears and closes. On an older server one pick is final.
 */
function WhoEditor({
  people,
  selected,
  many,
  onChange,
}: {
  people: PersonOption[];
  selected: string[];
  many: boolean;
  onChange: (id: string) => void;
}) {
  const close = useClosePropertyRow();
  return (
    <PeoplePicker
      people={people}
      selected={selected}
      onChange={(id) => {
        onChange(id);
        if (!many || !id || id === JUST_ME_ID) close();
      }}
    />
  );
}



/** Snooze: the shared presets as chips. A pick moves Due and closes the row. */
function SnoozeEditor({ onPick }: { onPick: (dur: (typeof TASK_SNOOZE_PRESETS)[number]['dur']) => void }) {
  const close = useClosePropertyRow();
  return (
    <ChoiceChips
      options={TASK_SNOOZE_PRESETS.map((o) => ({ value: o.dur, label: o.label }))}
      value={null}
      onChange={(dur) => {
        onPick(dur);
        close();
      }}
      ariaLabel="Snooze for"
    />
  );
}

/**
 * Checklist: the linked checklist opens in place under the row, ticks and
 * all. A to-do without one offers Add checklist, which links a new one and
 * opens it ready to type.
 */
function ChecklistRow({
  task,
  currentUserId,
  checklistId,
  onAdded,
}: {
  task: HouseholdTask;
  currentUserId: string | null;
  checklistId: string | null;
  onAdded: (checklistId: string) => void;
}) {
  const { addChecklist } = useAddChecklistToTask(task, currentUserId);
  const { checklist, items } = useLinkedChecklist(task.group_id, checklistId);
  const [justAdded, setJustAdded] = useState(false);
  const { done, total } = completion(items);
  if (!checklist) {
    if (task.done) return null;
    return (
      <PropertyRow id="checklist" leading={<PropertyIcon Icon={ListTodo} />} label="Checklist" value="None" valueSet={false}>
        <ChoiceChips
          options={[{ value: 'add', label: 'Add checklist' }]}
          value={null}
          onChange={() => {
            onAdded(addChecklist().checklist.id);
            setJustAdded(true);
          }}
          ariaLabel="Add checklist"
        />
      </PropertyRow>
    );
  }
  return (
    <PropertyRow id="checklist" leading={<PropertyIcon Icon={ListTodo} />} label="Checklist" value={total ? `${done}/${total}` : 'Empty'} valueSet={total > 0}>
      <TaskChecklistPanel checklist={checklist} items={items} currentUserId={currentUserId} autoFocusAdd={justAdded} />
    </PropertyRow>
  );
}
