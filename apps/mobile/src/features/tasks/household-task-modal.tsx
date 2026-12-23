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
  completion,
  TASK_SNOOZE_PRESETS,
  useAddChecklistToTask,
  useLinkedChecklist,
  JUST_ME_ID,
  JUST_ME_LABEL,
  repeatValueLabel,
  timeValueLabel,
  useModules,
  type GroupMember,
  type HouseholdTask,
  type MemberProfiles,
  TASK_PRIORITY_OPTIONS,
  useTaskForm,
  type TaskSnoozeLength,
} from '@homeup/core';
import { FilesRow } from '@/components/documents/files-row';
import { ContactRow } from '@/components/contacts/contact-row';
import { RepeatField } from './repeat-field';
import { useDataCache } from '@/lib/data-cache';
import { UpdatesRow } from '@/components/waiting/updates-row';
import { WaitingOnRow } from '@/components/waiting/waiting-on-row';
import { sectionIconFor } from '@/lib/section-icons';

// Hearth v2 (E1): the sheet's band wears the section's identity tile.
const HOUSEHOLD_SECTION = { id: 'household', Icon: sectionIconFor('household') };
// The moves under the title: core names them, each wears its picture here.
const MOVE_ICON = { done: Check, tomorrow: CornerUpRight, later: AlarmClock, comment: MessageSquare } as const;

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
  const { userSettings } = useDataCache();
  const form = useTaskForm({
    open,
    task,
    groupId,
    currentUserId,
    groupMembers,
    memberProfiles,
    defaultPrivate: userSettings?.tasks_default_private,
    title: defaultTitle,
    dueDate: initialDueDate,
    dueTime: initialDueTime,
    onClose,
    onSave,
  });
  const { draft, view, live, names } = form;

  const people = React.useMemo<PersonOption[]>(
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
      icon: <CalendarDays size={14} className="text-muted-foreground" />,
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
      open={open}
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
          {!!view.dueDate && (
            <PropertyRow id="time" leading={<PropertyIcon Icon={Clock} />} label="Time" value={timeValueLabel(view.dueTime)} valueSet={!!view.dueTime}>
              <TimeEditor value={view.dueTime} onChange={form.setTime} />
            </PropertyRow>
          )}
          <PropertyRow id="who" leading={whoFace(28)} label="Who" value={form.whoLabel} valueSet={form.whoSet}>
            {whoEditor}
          </PropertyRow>
          {live && <WaitingOnRow groupId={groupId} kind="household_task" item={live} owner={live.assigned_to} save={(patch) => form.patchRow(live.id, patch)} />}
          {task && <ContactRow groupId={task.group_id} entityType="household_task" entityId={task.id} privateItem={task.private} onNavigate={form.submit} />}
          {task && <FilesRow groupId={task.group_id} entityType="household_task" entityId={task.id} privateItem={task.private} />}
          <PropertyRow
            id="repeat"
            leading={<PropertyIcon Icon={Repeat} />}
            label="Repeat"
            value={repeatValueLabel(view.repeat)}
            valueSet={!!view.repeat.recurrence_days}
          >
            <RepeatField inline value={view.repeat} dueDate={view.dueDate || null} rules={form.rules} onChange={form.setRepeat} />
          </PropertyRow>
          <PropertyRow
            id="priority"
            leading={<PropertyIcon Icon={Flag} />}
            label="Priority"
            valueSet={draft.priority !== 'medium'}
            control={
              <SegmentedControl options={TASK_PRIORITY_OPTIONS} value={draft.priority} onChange={(priority) => form.set({ priority })} size="sm" accessibilityLabel="Priority" />
            }
          />
          {/* Snooze has no row of its own any more: the Later move opens it (S3). */}
          {task && !task.done && form.openRow === 'snooze' && (
            <PropertyRow id="snooze" leading={<PropertyIcon Icon={AlarmClock} />} label="Later" value="Push it later" valueSet={false}>
              <SnoozeEditor onPick={form.snooze} />
            </PropertyRow>
          )}
          <PropertyRow id="notes" leading={<PropertyIcon Icon={StickyNote} />} label="Notes" value={firstNoteLine || 'None'} valueSet={!!firstNoteLine} detail={<PropertyDetailText>{draft.notes.trim()}</PropertyDetailText>}>
            <TextInput
              value={draft.notes}
              onChangeText={(notes) => form.set({ notes })}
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
              checklistId={form.checklistId}
              onAdded={form.setChecklistId}
            />
          )}
          {live && <UpdatesRow kind="household_task" entityId={live.id} waitingSince={live.waiting_since} privacy={{ private: live.private, owner: live.assigned_to }} supabase={supabase} onChanged={onCommentsChanged} />}
        </PropertyGroup>
        {task?.done && (
          <ListGroup>
            <ListItem accessibilityRole="button" onPress={form.markNotDone} className="items-center">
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
