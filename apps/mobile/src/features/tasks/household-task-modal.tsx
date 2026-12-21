// The to-do sheet on the phone, on the shared ItemSheet (Hearth §7): adding
// opens the quick line (title, Due and Who chips on the keyboard, More for
// the rest); editing opens the list and saves as it closes. Web twin:
// apps/web/src/app/tasks/household-task-modal.tsx. The Repeat field
// (./repeat-field) keeps its Google Calendar style rules.
// Every way into a to-do opens this sheet: a tap, a hold on its row, search,
// the calendar. Editing also offers what the old hold menu had: Snooze,
// Checklist, Comments and Mark not done (Just me lives in Who).
import * as React from 'react';
import { TextInput } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  StickyNote,
  CalendarDays,
  Clock,
  Flag,
  Repeat,
  AlarmClock,
  ListTodo,
  RotateCcw,
  Check,
  CornerUpRight,
  MessageSquare,
} from '@homeup/ui/src/icons';
import {
  Avatar,
  AvatarStack,
  Text,
  ChoiceChips,
  DueEditor,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemLeading,
  TaskChecklistPanel,
  ItemSheet,
  ItemMoves,
  PropertyDetailText,
  type ItemMove,
  memberLabel,
  AnyoneFace,
  JustMeFace,
  PeoplePicker,
  PropertyGroup,
  PropertyIcon,
  PropertyRow,
  PropertyRows,
  SegmentedControl,
  TimeEditor,
  useClosePropertyRow,
  withSheetPresence,
  type ItemSheetQuickField,
  type PersonOption,
} from '@homeup/ui';
import {
  applyTaskCompletion,
  assigneesOf,
  completion,
  dueValueLabel,
  isWaiting,
  TASK_SNOOZE_PRESETS,
  taskSnoozePatch,
  useAddChecklistToTask,
  useLinkedChecklist,
  useRows,
  useStoreHelpers,
  householdTasks$,
  peopleLabel,
  JUST_ME_ID,
  JUST_ME_LABEL,
  justMeDraft,
  newTaskStartsPrivate,
  pickWho as pickWhoDraft,
  whoSaveFields,
  itemSheetDrafts,
  itemTitleError,
  matchTitleWords,
  stripTitleWords,
  personFirstName,
  repeatFollowDue,
  repeatSaveFields,
  repeatValueLabel,
  taskRepeatFields,
  timeValueLabel,
  todayISO,
  useModules,
  type GroupMember,
  type HouseholdTask,
  type TaskRepeatFields,
  type TitleMatch,
} from '@homeup/core';
import { FilesRow } from '@/components/documents/files-row';
import { ContactRow } from '@/components/contacts/contact-row';
import { RepeatField } from './repeat-field';
import { randomUUID } from '@/lib/uuid';
import { useDataCache } from '@/lib/data-cache';
import { UpdatesRow } from '@/components/waiting/updates-row';
import { WaitingOnRow } from '@/components/waiting/waiting-on-row';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet's band wears the section's identity tile.
const HOUSEHOLD_SECTION = { id: 'household', Icon: sectionIconFor('household') };
const DRAFT_KEY = 'household-task';

type Priority = 'low' | 'medium' | 'high';
type MemberProfiles = Record<string, { email: string; name: string | null; avatar: string | null }>;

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
  open: boolean;
  task?: HouseholdTask;
  groupId: string;
  currentUserId: string | null;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  /** HOUP-87: pre-fill a new task's due date/time from a calendar slot long-press. Ignored when `task` is set (editing). */
  initialDueDate?: string;
  initialDueTime?: string;
  /** HOUP-147: pre-fill a new task's title (global search "Add as…"). Ignored when `task` is set (editing). */
  defaultTitle?: string;
  onClose: () => void;
  onSave: (task: HouseholdTask) => void;
  onDelete?: (taskId: string) => void;
  /** Comments client; defaults to the signed-in one. */
  supabase?: SupabaseClient;
  /** A comment was added or removed (the Tasks list refreshes its counts). */
  onCommentsChanged?: () => void;
}

function HouseholdTaskSheet({
  open,
  task,
  groupId,
  currentUserId,
  groupMembers,
  memberProfiles,
  initialDueDate,
  initialDueTime,
  defaultTitle,
  onClose,
  onSave,
  onDelete,
  supabase,
  onCommentsChanged,
}: HouseholdTaskModalProps) {
  const modules = useModules();
  const checklistsOn = modules.feature('tasks.checklists');
  const rules = modules.server('tasks.repeat-rules');
  // Several people needs the assignees list; an older server keeps one.
  const assigneeList = modules.server('household.assignees');
  const { userSettings } = useDataCache();
  // New to-dos start as the person's Task defaults say: shared unless they chose Just me.
  const startPrivate = newTaskStartsPrivate(userSettings?.tasks_default_private, modules.server('tasks.default-private'));
  const addPerson = (ids: string[], id: string) => (ids.includes(id) ? ids : assigneeList ? [...ids, id] : [id]);
  const today = todayISO();

  // The caller remounts this component on `task?.id ?? 'new'`, so the
  // initializer alone seeds the form. A blank add picks up a kept draft.
  const [form, setForm] = React.useState<Draft>(() => {
    if (task) {
      return {
        title: task.title,
        dueDate: task.due_date ?? '',
        dueTime: task.due_time?.slice(0, 5) ?? '',
        priority: (task.priority ?? 'medium') as Priority,
        // An edited task that is Unassigned stays Unassigned.
        assignees: assigneesOf(task),
        private: !!task.private,
        repeat: taskRepeatFields(task),
        notes: task.notes ?? '',
      };
    }
    const prefilled = defaultTitle != null || initialDueDate != null || initialDueTime != null;
    const kept = prefilled ? undefined : itemSheetDrafts.get<Draft>(DRAFT_KEY);
    return (
      kept ?? {
        title: defaultTitle ?? '',
        // A new to-do starts due today, for whoever opened it.
        dueDate: initialDueDate || today,
        dueTime: initialDueTime ?? '',
        priority: 'medium',
        assignees: currentUserId ? [currentUserId] : [],
        private: startPrivate && !!currentUserId,
        repeat: { recurrence_days: null },
        notes: '',
      }
    );
  });
  const initial = React.useRef(form);
  // The sheet holds the to-do as it opened: a checklist added here is kept
  // by id so the row shows it and the save on close keeps the link.
  const [linkedChecklistId, setLinkedChecklistId] = React.useState(task?.linked_checklist_id ?? null);
  // The to-do as it is now: a tick in the checklist here can mark it done or
  // reopen it, so the save on close starts from this, not the opening copy.
  const live = useRows<HouseholdTask>(householdTasks$(groupId), (r) => r.id === task?.id)[0];
  const { patchRow, writeRow } = useStoreHelpers(householdTasks$(groupId), currentUserId);
  // The open row, so a move under the title can open one (Later opens Snooze, Comment opens Updates).
  const [openRow, setOpenRow] = React.useState<string | null>(null);
  // A snooze moves Due without detaching a moving template, as every snooze does.
  const snoozedDue = React.useRef<string | null>(null);
  const [attempted, setAttempted] = React.useState(false);
  const [nudge, setNudge] = React.useState(0);

  const set = (patch: Partial<Draft>) => setForm((f) => ({ ...f, ...patch }));

  // Title words (Hearth §13.14): a date, time or "@sam" in the title sets
  // Due, Time or Who while it stays in the title, lit, and Add takes it out.
  // Picking that field by hand turns the word back into plain text.
  const [ignored, setIgnored] = React.useState<string[]>([]);
  const wordPeople = React.useMemo(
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

  // Moving the date keeps a picked repeat on the same pattern ("Weekly on
  // Sunday" becomes "Weekly on Monday"); a custom rule stays as it is.
  // Clearing the date clears the time too.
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
    snoozedDue.current = dueDate;
    setForm((f) => ({ ...f, dueDate, dueTime: patch.due_time ?? view.dueTime }));
  };

  const build = (f: Draft): HouseholdTask => {
    // A repeating task with no date starts on its rule's first day.
    const { due_date, ...repeatFields } = repeatSaveFields(f.repeat, f.dueDate || null, today);
    const due_time = due_date ? f.dueTime || null : null;
    const fields = {
      title: f.title.trim(),
      due_date,
      due_time,
      priority: f.priority,
      ...whoSaveFields(f, currentUserId, assigneeList),
      ...repeatFields,
      notes: f.notes.trim() || null,
    };
    if (task) {
      // Detach from the moving template when the date changed by hand.
      const detach = !!task.template_key && task.offset_days != null && due_date !== task.due_date && due_date !== snoozedDue.current;
      const linked = linkedChecklistId !== (task.linked_checklist_id ?? null) ? { linked_checklist_id: linkedChecklistId } : {};
      return { ...(live ?? task), ...fields, ...linked, ...(detach ? { template_key: null, offset_days: null } : {}) };
    }
    return {
      id: randomUUID(),
      group_id: groupId,
      ...fields,
      offset_days: null,
      done: false,
      completed_at: null,
      template_key: null,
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
      if (JSON.stringify(f) === JSON.stringify(initial.current)) onClose();
      else onSave(build(f));
      return;
    }
    if (!final.title.trim()) {
      setAttempted(true);
      setNudge((n) => n + 1);
      return;
    }
    itemSheetDrafts.clear(DRAFT_KEY);
    onSave(build(final));
  };

  // A done to-do comes back undone, with any edits made here.
  const markNotDone = () => {
    if (!task) return;
    const f = view.title.trim() ? view : { ...view, title: task.title };
    onSave({ ...build(f), ...applyTaskCompletion(task, false, { nextId: '' }).update });
  };

  // S3 moves under the title (HOUP-926). Done and Tomorrow keep any edits made here and close the sheet.
  const edited = () => (view.title.trim() || !task ? view : { ...view, title: task.title });
  const markDone = () => {
    if (!task) return;
    const row = build(edited());
    const { update, createNextOccurrence } = applyTaskCompletion(row, true, { nextId: randomUUID() });
    if (createNextOccurrence) writeRow(createNextOccurrence);
    onSave({ ...row, ...update });
  };
  const moveToTomorrow = () => {
    if (!task) return;
    const f = edited();
    const patch = taskSnoozePatch({ due_date: f.dueDate || null, due_time: f.dueTime || null }, '1d', today);
    const dueDate = patch.due_date ?? (f.dueDate || today);
    snoozedDue.current = dueDate;
    onSave(build({ ...f, dueDate, dueTime: patch.due_time ?? f.dueTime }));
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
    // Typing is never lost to a stray swipe: the draft waits for the next add.
    const touched = JSON.stringify(form) !== JSON.stringify(initial.current);
    if (form.title.trim() && touched) itemSheetDrafts.set(DRAFT_KEY, form);
    else if (!form.title.trim()) itemSheetDrafts.clear(DRAFT_KEY);
    onClose();
  };

  const people = React.useMemo<PersonOption[]>(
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

  const quickFields: ItemSheetQuickField[] = [
    {
      id: 'due',
      label: dueValueLabel(view.dueDate, today, isWaiting(live ?? task)),
      icon: <CalendarDays size={14} className="text-muted-foreground" />,
      set: !!view.dueDate,
      lit: lit('due') || lit('time'),
      trayLabel: 'Due',
      editor: <DueEditor value={view.dueDate} onChange={setDue} />,
    },
    {
      id: 'who',
      label: whoLabel,
      icon: whoFace(18),
      set: view.private || view.assignees.length > 0,
      lit: lit('who') || lit('private'),
      trayLabel: 'Who',
      editor: <WhoEditor people={people} selected={view.private ? [JUST_ME_ID] : view.assignees} many={assigneeList} onChange={pickWho} />,
    },
  ];

  const firstNoteLine = form.notes.trim().split('\n')[0];

  return (
    <ItemSheet
      open={open}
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
          {!!view.dueDate && (
            <PropertyRow id="time" leading={<PropertyIcon Icon={Clock} />} label="Time" value={timeValueLabel(view.dueTime)} valueSet={!!view.dueTime}>
              <TimeEditor value={view.dueTime} onChange={(dueTime) => pickTime(dueTime)} />
            </PropertyRow>
          )}
          <PropertyRow id="who" leading={whoFace(28)} label="Who" value={whoLabel} valueSet={view.private || view.assignees.length > 0}>
            <WhoEditor people={people} selected={view.private ? [JUST_ME_ID] : view.assignees} many={assigneeList} onChange={pickWho} />
          </PropertyRow>
          {task && <WaitingOnRow groupId={task.group_id} kind="household_task" item={live ?? task} owner={(live ?? task).assigned_to} save={(patch) => patchRow(task.id, patch)} />}
          {task && <ContactRow groupId={task.group_id} entityType="household_task" entityId={task.id} privateItem={task.private} onNavigate={submit} />}
          {task && <FilesRow groupId={task.group_id} entityType="household_task" entityId={task.id} privateItem={task.private} />}
          <PropertyRow
            id="repeat"
            leading={<PropertyIcon Icon={Repeat} />}
            label="Repeat"
            value={repeatValueLabel(view.repeat)}
            valueSet={!!view.repeat.recurrence_days}
          >
            <RepeatField inline value={view.repeat} dueDate={view.dueDate || null} rules={rules} onChange={pickRepeat} />
          </PropertyRow>
          <PropertyRow
            id="priority"
            leading={<PropertyIcon Icon={Flag} />}
            label="Priority"
            valueSet={form.priority !== 'medium'}
            control={
              <SegmentedControl options={PRIORITY_OPTIONS} value={form.priority} onChange={(priority) => set({ priority })} size="sm" accessibilityLabel="Priority" />
            }
          />
          {/* Snooze has no row of its own any more: the Later move opens it (S3). */}
          {task && !task.done && openRow === 'snooze' && (
            <PropertyRow id="snooze" leading={<PropertyIcon Icon={AlarmClock} />} label="Later" value="Push it later" valueSet={false}>
              <SnoozeEditor onPick={snooze} />
            </PropertyRow>
          )}
          <PropertyRow id="notes" leading={<PropertyIcon Icon={StickyNote} />} label="Notes" value={firstNoteLine || 'None'} valueSet={!!firstNoteLine} detail={<PropertyDetailText>{form.notes.trim()}</PropertyDetailText>}>
            <TextInput
              value={form.notes}
              onChangeText={(notes) => set({ notes })}
              placeholder="Anything to remember"
              multiline
              autoFocus
              textAlignVertical="top"
              className="min-h-20 rounded-xl bg-card px-3 py-2 text-body text-foreground placeholder:text-muted-foreground"
            />
          </PropertyRow>
          {task && checklistsOn && (
            <ChecklistRow
              key={task.id}
              task={task}
              currentUserId={currentUserId}
              checklistId={linkedChecklistId}
              onAdded={setLinkedChecklistId}
            />
          )}
          {task && <UpdatesRow kind="household_task" entityId={task.id} waitingSince={(live ?? task).waiting_since} privacy={{ private: (live ?? task).private, owner: (live ?? task).assigned_to }} supabase={supabase} onChanged={onCommentsChanged} />}
        </PropertyGroup>
        {task?.done && (
          <ListGroup>
            <ListItem accessibilityRole="button" onPress={markNotDone} className="items-center">
              <ListItemLeading className="mt-0">
                <PropertyIcon Icon={RotateCcw} />
              </ListItemLeading>
              <ListItemContent>
                <Text className="text-body font-medium text-foreground">Mark not done</Text>
              </ListItemContent>
            </ListItem>
          </ListGroup>
        )}
      </PropertyRows>
    </ItemSheet>
  );
}

/** Renders nothing while closed (ui SheetPresence), so its owner's renders skip it. */
export const HouseholdTaskModal = withSheetPresence(HouseholdTaskSheet);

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
      accessibilityLabel="Snooze for"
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
  const router = useRouter();
  const { addChecklist } = useAddChecklistToTask(task, currentUserId);
  const { checklist, items } = useLinkedChecklist(task.group_id, checklistId);
  const [justAdded, setJustAdded] = React.useState(false);
  const { done, total } = completion(items);
  if (!checklist) {
    if (task.done) return null;
    return (
      <PropertyRow id="checklist" leading={<PropertyIcon Icon={ListTodo} />} label="Checklist" value="None" valueSet={false}>
        <AddChecklist
          onAdd={() => {
            onAdded(addChecklist().checklist.id);
            setJustAdded(true);
          }}
        />
      </PropertyRow>
    );
  }
  return (
    <PropertyRow id="checklist" leading={<PropertyIcon Icon={ListTodo} />} label="Checklist" value={total ? `${done}/${total}` : 'Empty'} valueSet={total > 0}>
      <TaskChecklistPanel
        checklist={checklist}
        items={items}
        currentUserId={currentUserId}
        onOpenFull={() => router.push(`/checklists/${checklist.id}` as Href)}
        autoFocusAdd={justAdded}
      />
    </PropertyRow>
  );
}

function AddChecklist({ onAdd }: { onAdd: () => void }) {
  return (
    <ChoiceChips options={[{ value: 'add', label: 'Add checklist' }]} value={null} onChange={onAdd} accessibilityLabel="Add checklist" />
  );
}
