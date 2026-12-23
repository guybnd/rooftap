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

import { useMemo, useState } from 'react';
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
  completion,
  TASK_SNOOZE_PRESETS,
  useAddChecklistToTask,
  useLinkedChecklist,
  repeatValueLabel,
  timeValueLabel,
  useModules,
  JUST_ME_ID,
  JUST_ME_LABEL,
  type HouseholdTask,
  TASK_PRIORITY_OPTIONS,
  type ItemSheetQuickField,
  type PersonOption,
  useTaskForm,
  type TaskSnoozeLength,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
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
} from '@/components/ui/item-sheet';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ItemMoves } from '@/components/ui/item-moves';
import { RepeatField } from './repeat-field';
import { TaskChecklistPanel } from './task-checklist-panel';
import { FilesRow } from '@/components/documents/files-row';
import { ContactRow } from '@/components/contacts/contact-row';
import { UpdatesRow } from '@/components/waiting/updates-row';
import { WaitingOnRow } from '@/components/waiting/waiting-on-row';
import { ListGroup, ListItem } from '@/components/ui/list-item';
import { sectionIconFor } from '@/lib/section-icons';
import { HOUSEHOLD_TASKS_CHANGED_EVENT } from '@/hooks/use-overdue-task-count';

// Hearth v2 (E1): the sheet's band wears the section's identity tile.
const HOUSEHOLD_SECTION = { id: 'household', Icon: sectionIconFor('household') };
// The moves under the title: core names them, each wears its picture here.
const MOVE_ICON = { done: Check, tomorrow: CornerUpRight, later: AlarmClock, comment: MessageSquare } as const;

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
  const form = useTaskForm({
    open: isOpen,
    task,
    groupId,
    currentUserId,
    groupMembers,
    memberProfiles,
    defaultPrivate: userSettings?.tasks_default_private,
    title: defaultTitle,
    dueDate: defaultDueDate,
    dueTime: defaultDueTime,
    onDone: () => window.dispatchEvent(new Event(HOUSEHOLD_TASKS_CHANGED_EVENT)),
    onClose,
    onSave: (saved) => {
      onSave(saved);
      onClose();
    },
  });
  const { draft, view, live, names } = form;

  const people = useMemo<PersonOption[]>(
    () => [
      // Just me needs to know who you are; it sits first so it is one tap away.
      ...(currentUserId ? [{ id: JUST_ME_ID, name: JUST_ME_LABEL, face: <JustMeFace /> }] : []),
      { id: '', name: 'Anyone', face: <AnyoneFace /> },
      ...names.map((m) => ({ ...m, face: <Avatar userId={m.id} profiles={memberProfiles} size={34} /> })),
    ],
    [names, memberProfiles, currentUserId]
  );
  const whoFace = (size: number) =>
    view.private ? <JustMeFace size={size} /> : view.assignees.length > 0 ? <AvatarStack ids={view.assignees} profiles={memberProfiles} size={size} max={2} /> : <AnyoneFace size={size} />;
  const whoEditor = <WhoEditor people={people} selected={form.who} many={form.many} onChange={form.pickWho} />;

  const quickFields: ItemSheetQuickField[] = [
    {
      id: 'due',
      label: form.dueLabel,
      icon: <CalendarDays className="size-3.5 text-muted-foreground" />,
      set: !!view.dueDate,
      lit: form.lit('due', 'time'),
      trayLabel: 'Due',
      editor: <DueEditor value={view.dueDate} onChange={form.setDue} />,
    },
    { id: 'who', label: form.whoLabel, icon: whoFace(18), set: form.whoSet, lit: form.lit('who', 'private'), trayLabel: 'Who', editor: whoEditor },
  ];

  const firstNoteLine = draft.notes.trim().split('\n')[0];

  return (
    <ItemSheet
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) form.closeAdd();
      }}
      mode={task ? 'edit' : 'add'}
      section={HOUSEHOLD_SECTION}
      heading={task ? 'To-do' : 'New to-do'}
      caption="Household"
      title={draft.title}
      onTitleChange={(title) => form.set({ title })}
      titleMarks={form.words}
      titlePlaceholder="What needs doing?"
      titleError={form.titleError}
      nudge={form.nudge}
      quickFields={quickFields}
      onSubmit={form.submit}
      submitLabel="Add to-do"
      onDelete={task && onDelete ? () => { onDelete(task.id); onClose(); } : undefined}
      deleteLabel="Delete to-do"
      deleteConfirmTitle={task ? `Delete "${task.title}"?` : undefined}
      deleteConfirmMessage="This removes it from the list."
      bandExtra={task ? <ItemMoves moves={form.moves.map((m) => ({ ...m, Icon: MOVE_ICON[m.id] }))} /> : undefined}
      closeLabel={task ? 'Close' : undefined}
    >
      <PropertyRows openId={form.openRow} onOpenIdChange={form.setOpenRow}>
        <PropertyGroup>
          <PropertyRow id="due" leading={<PropertyIcon Icon={CalendarDays} />} label="Due" value={form.dueLabel} valueSet={!!view.dueDate}>
            <DueEditor value={view.dueDate} onChange={form.setDue} />
          </PropertyRow>
          {view.dueDate && (
            <PropertyRow id="time" leading={<PropertyIcon Icon={Clock} />} label="Time" value={timeValueLabel(view.dueTime)} valueSet={!!view.dueTime}>
              <TimeEditor value={view.dueTime} onChange={form.setTime} />
            </PropertyRow>
          )}
          <PropertyRow id="who" leading={whoFace(28)} label="Who" value={form.whoLabel} valueSet={form.whoSet}>
            {whoEditor}
          </PropertyRow>
          {live && <WaitingOnRow groupId={groupId} kind="household_task" item={live} owner={live.assigned_to} save={(patch) => form.patchRow(live.id, patch)} />}
          {task && <ContactRow groupId={groupId} entityType="household_task" entityId={task.id} privateItem={task.private} onNavigate={form.submit} />}
          {task && <FilesRow groupId={groupId} entityType="household_task" entityId={task.id} privateItem={task.private} />}
          <PropertyRow id="repeat" leading={<PropertyIcon Icon={Repeat} />} label="Repeat" value={repeatValueLabel(view.repeat)} valueSet={!!view.repeat.recurrence_days}>
            <RepeatField inline value={view.repeat} dueDate={view.dueDate || null} rules={form.rules} onChange={form.setRepeat} />
          </PropertyRow>
          <PropertyRow
            id="priority"
            leading={<PropertyIcon Icon={Flag} />}
            label="Priority"
            valueSet={draft.priority !== 'medium'}
            control={<SegmentedControl options={TASK_PRIORITY_OPTIONS} value={draft.priority} onChange={(priority) => form.set({ priority })} size="sm" ariaLabel="Priority" />}
          />
          {/* Snooze has no row of its own any more: the Later move opens it (S3). */}
          {task && !task.done && form.openRow === 'snooze' && (
            <PropertyRow id="snooze" leading={<PropertyIcon Icon={AlarmClock} />} label="Later" value="Push it later" valueSet={false}>
              <SnoozeEditor onPick={form.snooze} />
            </PropertyRow>
          )}
          <PropertyRow id="notes" leading={<PropertyIcon Icon={StickyNote} />} label="Notes" value={firstNoteLine || 'None'} valueSet={!!firstNoteLine} detail={<PropertyDetailText>{draft.notes.trim()}</PropertyDetailText>}>
            <textarea
              value={draft.notes}
              onChange={(e) => form.set({ notes: e.target.value })}
              placeholder="Anything to remember"
              aria-label="Notes"
              rows={3}
              autoFocus
              className="field-sizing-content min-h-20 w-full resize-none rounded-xl bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </PropertyRow>
          {task && checklistsOn && (
            <ChecklistRow key={task.id} task={task} currentUserId={currentUserId} checklistId={form.checklistId} onAdded={form.setChecklistId} />
          )}
          {live && <UpdatesRow kind="household_task" entityId={live.id} waitingSince={live.waiting_since} privacy={{ private: live.private, owner: live.assigned_to }} onChanged={onCommentsChanged} />}
        </PropertyGroup>
        {task?.done && (
          <ListGroup>
            <ListItem asChild>
              <button type="button" onClick={form.markNotDone} className="flex min-h-[55px] w-full items-center gap-3 font-medium text-foreground">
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
function SnoozeEditor({ onPick }: { onPick: (length: TaskSnoozeLength) => void }) {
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
