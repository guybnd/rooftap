// HOUP-120: native task row parity with apps/web/src/app/tasks/task-row.tsx.
// A tap opens the to-do sheet (HOUP-925; the screen's HouseholdTaskModal), a
// hold lifts the row with its moves, swipe
// right=complete/left=snooze (Hearth M3), completing settles for a beat
// before collapsing out (`@homeup/ui`'s `useRowExit` — a state-machine port
// of web's hook; the DOM grid-row collapse has no RN equivalent so this
// fades+slides instead of measuring height), the title and notes are edited
// in the sheet, assignee shows as a trailing avatar via `AssigneePicker`,
// and reminder-origin tasks show a backlink chip.
//
// HOUP-198: long-press used to be a plain RN `Pressable.onLongPress` wrapped
// around the row and nested inside SwipeActions' Pan `GestureDetector` — that
// combination silently never fires the long-press (RNGH's native Pan
// recognizer claims the touch responder before the Pressable's JS-timer-based
// long-press can complete), which is the actual "hold-to-edit does nothing"
// bug. Long-press now goes through SwipeActions' own `onLongPress`, composed
// via `Gesture.Race` with its Pan gesture so RNGH arbitrates pan-vs-hold
// itself instead of two uncoordinated touch systems.
//
// HOUP-123: Comments + (when linked) Checklist N/M portal chips via
// `PortalChipRow`, each expanding inline via `ListItemBody` (mirrors web's
// showComments/showChecklist toggle state) — Hearth PC1-6 (neutral tone,
// opens in place) and H3 (local meter).
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useRouter, type Href } from 'expo-router';
import { observable } from '@legendapp/state';
import { use$ } from '@legendapp/state/react';
import {
  AlarmClock,
  Check,
  ChevronRight,
  Clock,
  CornerUpRight,
  Ellipsis,
  ListTodo,
  MessageSquare,
  Repeat,
  RotateCcw,
  Sparkles,
} from '@homeup/ui/src/icons';
import {
  Text,
  AssigneePicker,
  Avatar,
  AvatarStack,
  ChecklistMeter,
  LeadingTile,
  PopKeywordMark,
  ListItem,
  ListItemBody,
  ListItemContent,
  ListItemLeading,
  ListItemMeta,
  ListItemTitle,
  ListItemTitleText,
  ListItemTrailing,
  PortalChipRow,
  CommentLine,
  SnoozeUndercard,
  SwipeActions,
  TaskChecklistPanel,
  cn,
  haptics,
  useHoldFill,
  useRowExit,
  ScratchOff,
  DoneStamp,
  DoneTick,
  DonePop,
  leadingTileShape,
  type PortalChipDef,
  type PeelCommand,
  type SwipeConfig,
  usePopRoundCheck,
  PopOnBlockContext,
  type LiftAct,
  PopMineIn,
  memoRow,
} from '@homeup/ui';
import {
  completion,
  daysBetweenISO,
  feedRowWhen,
  heroItemSectionId,
  rowSourceLabel,
  parseReminderKey,
  useToday,
  useModules,
  repeatValueLabel,
  type Checklist,
  type ChecklistTaskItem,
  type GroupMember,
  type HeroItem,
  type HouseholdTask,
  type ModuleFeatureId,
  type TaskRepeatFields,
  assigneesOf,
  canTogglePrivate,
  isWaitingHeld,
  wasDueLabel,
  openCommentsSheet,
  openCommentsSheetForPush,
  commentLineParts,
  useCommentsUnread,
  type LatestComment,
} from '@homeup/core';
import { SNOOZE_PRESETS, SnoozeDatePicker, type SnoozeDuration } from './task-snooze';
import { sectionIconFor } from '@/lib/section-icons';
import { WaitingSticker } from '@/components/waiting/waiting-sticker';
import { migrateFromSecureStore, writeLocalPref } from '@/lib/local-prefs';
import { displayLocale } from '@homeup/core';

type Priority = 'low' | 'medium' | 'high';
type MemberProfiles = Record<string, { email: string; name: string | null; avatar: string | null }>;

const PRIORITY_META: Record<string, string> = {
  low: 'text-muted-foreground',
  medium: 'text-warning',
  high: 'text-destructive',
};
const PRIORITY_LABEL: Record<string, string> = { low: 'Low', medium: 'Med', high: 'High' };

// HOUP-144: mirrors apps/web/src/hooks/use-long-press.ts's trackProgress fill —
// a 100ms grace before the fill starts counting up, reaching 1 exactly as the
// 500ms long-press fires. Driven by `useHoldFill` (packages/ui), fed by
// SwipeActions' onHoldStart/onHoldEnd (HOUP-198).
const LONG_PRESS_MS = 500;

// Origin backlink for reminder tasks (FLUX-116 on web). `tracked_item` has no
// mobile destination yet (no warranties route exists under apps/mobile/src/app)
// so it's intentionally omitted — those tasks fall through to no badge.
// Modules: each link needs Tasks and its origin module (module-features.ts);
// the reminder task itself stays.
const REMINDER_ORIGIN: Partial<Record<string, { label: string; route: Href; feature: ModuleFeatureId }>> = {
  cost: { label: 'Costs', route: '/costs' as Href, feature: 'tasks.from-cost' },
  document: { label: 'Documents', route: '/documents' as Href, feature: 'tasks.from-document' },
};

// The Home row's icon tile is its tick: the done face covers it (theme kit `done: 'flare'`).
const TILE_FACE = leadingTileShape('lg');
const TILE_FACE_DONE = { ...TILE_FACE, done: true };

function formatTime(time: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) return time;
  const h = Number(m[1]);
  const period = h < 12 ? 'am' : 'pm';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${m[2]}${period}`;
}

function dueMeta(dueDate: string, today: string, held = false): { label: string; className: string } {
  const diff = daysBetweenISO(today, dueDate);
  // A to-do waiting on someone is not overdue (HOUP-837).
  if (diff < 0 && held) return { label: wasDueLabel(dueDate), className: 'text-muted-foreground' };
  if (diff < 0) return { label: `${Math.abs(diff)}d overdue`, className: 'text-destructive' };
  if (diff === 0) return { label: 'Today', className: 'text-warning' };
  if (diff === 1) return { label: 'Tomorrow', className: 'text-foreground' };
  // H6: a weekday inside the coming week, then a short date (mirrors web).
  const date = new Date(`${dueDate}T00:00:00`);
  const label =
    diff > 0 && diff < 7
      ? date.toLocaleDateString(displayLocale(), { weekday: 'short' })
      : date.toLocaleDateString(displayLocale(), { month: 'short', day: 'numeric' });
  return { label, className: 'text-muted-foreground' };
}

function absoluteDateLabel(dueDate: string): string {
  const d = new Date(`${dueDate}T00:00:00`);
  return d.toLocaleDateString(displayLocale(), { day: 'numeric', month: 'short' });
}

// HOUP-283: tapping a due date toggles relative<->absolute display, app-wide
// and persisted as a local pref (core local-prefs.ts). One module-level observable
// (not per-row state) so every mounted TaskRow — the Tasks screen and the
// home agenda both render this same component — reacts together.
type DateDisplayMode = 'relative' | 'absolute';
const dateDisplayMode$ = observable<DateDisplayMode>('relative');
let dateDisplayModeLoaded = false;
function ensureDateDisplayModeLoaded() {
  if (dateDisplayModeLoaded) return;
  dateDisplayModeLoaded = true;
  migrateFromSecureStore('tasks.dateDisplay').then((stored) => {
    if (stored === 'relative' || stored === 'absolute') dateDisplayMode$.set(stored);
  });
}
function toggleDateDisplayMode() {
  const next: DateDisplayMode = dateDisplayMode$.get() === 'relative' ? 'absolute' : 'relative';
  dateDisplayMode$.set(next);
  writeLocalPref('tasks.dateDisplay', next);
}

// ── Swipe configs (Hearth M3: right=complete/left=snooze) ──────────────────
const DONE_CFG: SwipeConfig = { bg: 'bg-success/15', activeBg: 'bg-success', icon: <Check size={18} className="text-success-foreground" />, label: 'Done' };
const SNOOZE_CFG: SwipeConfig = { bg: 'bg-warning/15', activeBg: 'bg-warning', icon: <AlarmClock size={18} className="text-warning-foreground" />, label: 'Snooze' };
const UNDO_CFG: SwipeConfig = { bg: 'bg-muted-foreground/15', activeBg: 'bg-muted-foreground', icon: <RotateCcw size={18} className="text-background" />, label: 'Undo' };

// HOUP-175: web's inline snooze undercard — same presets as the quick menu,
// plus "Pick date", which opens the custom-date picker instead of snoozing.
const SNOOZE_OPTIONS: { value: SnoozeDuration | 'date'; label: string }[] = [
  ...SNOOZE_PRESETS.map((o) => ({ value: o.dur, label: o.label })),
  { value: 'date', label: 'Pick date' },
];

interface TaskRowProps {
  task: HouseholdTask;
  /** "Waiting on Mira · 9 days" for a waiting to-do (core useWaitingStickers), or null. */
  waitingLabel?: string | null;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  currentUserId: string | null;
  /** HOUP-121: deep-linked via /tasks?focus=<id> — briefly highlights the row. */
  focused?: boolean;
  /** HOUP-876: a comment a push opened on the focused row: comments open and it glows. */
  focusComment?: string | null;
  onToggleComplete: (task: HouseholdTask) => void;
  onEdit: (task: HouseholdTask) => void;
  onDelete: (task: HouseholdTask) => void;
  onSnooze: (task: HouseholdTask, dur: SnoozeDuration) => void;
  onReassign: (task: HouseholdTask, userId: string | null) => void;
  /** Switches a to-do between Just me and shared (use-task-privacy.ts); omit to hide it. */
  onTogglePrivate?: (task: HouseholdTask) => void;
  onPriorityChange: (task: HouseholdTask, priority: Priority) => void;
  onRecurrenceChange: (task: HouseholdTask, repeat: TaskRepeatFields) => void;
  onFieldChange: (task: HouseholdTask, field: 'title' | 'due_date' | 'notes', value: string) => void;
  /** HOUP-123: task.linked_checklist_id → checklist, for the inline "Checklist N/M" chip + panel. */
  checklistsById?: Record<string, Checklist>;
  /** HOUP-123: checklist id → its live items, for the same inline panel. */
  checklistItemsByChecklistId?: Record<string, ChecklistTaskItem[]>;
  /**
   * HOUP-185: this row's comment count, looked up by the owning list from one
   * batched `useEntityCommentCounts` query instead of each row firing its own
   * head-count query on mount.
   */
  commentCount: number;
  /** HOUP-894: the newest comment, from the same batched query, for the row's comment line. */
  latestComment?: LatestComment;
  /** Re-fetch the list's batched counts (e.g. after this row's expanded Comments panel adds/removes a comment). */
  onCommentsChanged: () => void;
}

function TaskRowView({
  waitingLabel,
  task,
  groupMembers,
  memberProfiles,
  currentUserId,
  focused = false,
  focusComment = null,
  onToggleComplete,
  onEdit,
  onDelete,
  onSnooze,
  onReassign,
  onTogglePrivate,
  onPriorityChange,
  onRecurrenceChange,
  onFieldChange,
  checklistsById,
  checklistItemsByChecklistId,
  commentCount,
  latestComment,
  onCommentsChanged,
}: TaskRowProps) {
  const router = useRouter();
  const priority = (task.priority ?? 'medium') as Priority;
  // The shared day clock (core useToday): "Today" turns to "1d overdue" at midnight, though the row is memoised.
  const today = useToday();
  const due = !task.done && task.due_date ? dueMeta(task.due_date, today, isWaitingHeld(task)) : null;

  // HOUP-892 (peek A): comments open in the one sheet over the list.
  const commentsTarget = () => ({
    kind: 'task' as const,
    entityId: task.id,
    title: task.title,
    privacy: { private: task.private, owner: task.assigned_to },
    onChanged: onCommentsChanged,
  });
  const openComments = () => openCommentsSheet(commentsTarget());
  const commentsUnread = useCommentsUnread(getCurrentSupabaseClient(), task.group_id, 'task', task.id, latestComment?.created_at);
  const commentLine = commentLineParts({ count: commentCount, latest: latestComment ?? null }, currentUserId, memberProfiles, commentsUnread);
  // HOUP-876: a push for a tag opens the sheet on that comment, which glows.
  React.useEffect(() => {
    if (focused && focusComment) openCommentsSheetForPush({ ...commentsTarget(), highlightId: focusComment });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, focusComment]);
  const [showChecklist, setShowChecklist] = React.useState(false);
  // HOUP-175: swipe-left reveals this inline undercard instead of escalating
  // straight to the quick-menu sheet (mirrors web's SnoozePicker).
  const [showSnooze, setShowSnooze] = React.useState(false);
  const [snoozeDateOpen, setSnoozeDateOpen] = React.useState(false);

  // HOUP-283: load the persisted relative/absolute preference once per app
  // session (idempotent — see `ensureDateDisplayModeLoaded`), then subscribe
  // this row to the shared observable so every row's due date reacts to the
  // toggle no matter which row triggered it.
  React.useEffect(() => {
    ensureDateDisplayModeLoaded();
  }, []);
  const dateDisplayMode = use$(dateDisplayMode$);

  // HOUP-144: arming feedback for the hold-to-edit long-press — ListItem's
  // `holdProgress` renders the pencil fill (packages/ui's HoldFillOverlay).
  const holdFill = useHoldFill(LONG_PRESS_MS);

  const modules = useModules();
  // HOUP-123: the linked checklist (if any) — drives the "Checklist N/M"
  // portal chip and its inline expanding panel (mirrors web's task-row.tsx).
  // Modules: the chip, panel and "Add checklist" need Tasks and Checklists (module-features.ts).
  const checklistsOn = modules.feature('tasks.checklists');
  const checklist = checklistsOn && task.linked_checklist_id ? checklistsById?.[task.linked_checklist_id] : undefined;
  const checklistItems = checklist ? checklistItemsByChecklistId?.[checklist.id] ?? [] : [];

  const exit = useRowExit<SnoozeDuration>(
    () => onToggleComplete(task),
    (dur) => onSnooze(task, dur)
  );
  // Hold (and the lift's More) opens the one to-do sheet, the same one a tap
  // or search opens (HOUP-741). The old quick menu is gone.
  const openSheet = () => {
    haptics.commit();
    onEdit(task);
  };
  // Pop: the moves a held row shows around it once it has lifted (ui pop-lift.tsx).
  const liftActs: LiftAct[] = [
    { key: 'done', label: 'Done', kind: 'done', icon: (color) => <Check size={17} strokeWidth={3} color={color} />, leave: 'stamp', onPress: () => onToggleComplete(task), onOwn: exit.startComplete },
    { key: 'tomorrow', label: 'Tomorrow', kind: 'tomorrow', icon: (color) => <CornerUpRight size={17} strokeWidth={2.5} color={color} />, leave: 'carry', carryTo: 'tomorrow', onPress: () => onSnooze(task, '1d'), onOwn: () => exit.startSnooze('1d') },
    // HOUP-892: Guy, 2026-12-11: the lift's third move is Comment, not Mine.
    // The row's person mark already assigns, so the lift opens the comments sheet.
    { key: 'comment', label: 'Comment', kind: 'comment', icon: (color) => <MessageSquare size={17} strokeWidth={2.5} color={color} />, onPress: () => openComments() },
    { key: 'more', label: 'More', kind: 'more', icon: (color) => <Ellipsis size={17} strokeWidth={2.5} color={color} />, onPress: () => openSheet() },
  ];

  // Real data caught up (or a snooze changed the due date while mid-exit,
  // HOUP-8 parity) — drop the optimistic phase rather than double-fire.
  React.useEffect(() => {
    if (task.done) exit.cancelComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.done]);
  React.useEffect(() => {
    if (exit.phase === 'snoozing') exit.cancelComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.due_date, task.due_time]);

  const reminder = parseReminderKey(task.template_key);
  const origin = reminder ? REMINDER_ORIGIN[reminder.kind] : undefined;
  const reminderOrigin = origin && modules.feature(origin.feature) ? origin : undefined;

  // Comments + (when linked) Checklist portal chips. Portal budget stays ≤3
  // (PC4). PC7: an empty thread prints nothing (it would cost every row a
  // line); the hold menu's Comments row is how the first one gets added
  // (HOUP-283's "a first comment must be reachable"). Mirrors web.
  const portalChips: PortalChipDef[] = [];
  if (checklist) {
    const { done: checklistDone, total: checklistTotal } = completion(checklistItems);
    portalChips.push({
      key: 'checklist',
      icon: <ListTodo size={11} className="text-muted-foreground" />,
      label: (
        <View className="flex-row items-center gap-1.5">
          <Text
            className="text-caption font-medium text-muted-foreground"
            style={Platform.OS === 'android' ? { includeFontPadding: false } : undefined}
          >
            Checklist {checklistDone}/{checklistTotal}
          </Text>
          {checklistTotal > 0 && <ChecklistMeter done={checklistDone} total={checklistTotal} />}
        </View>
      ),
      tone: 'neutral',
      onOpen: () => {
        setShowChecklist((v) => !v);
      },
    });
  }

  const roundCheck = usePopRoundCheck();
  // On a filled row (Tasks' due fill at night) icons take the block's ink, like Text.
  const blockInk = React.useContext(PopOnBlockContext)?.ink.color;

  // A plain JSX value (NOT a nested function component) — declaring a
  // component function inside another component's render body would give
  // React a brand-new component type every render, remounting the whole row
  // (and losing its animation state) on every re-render of TaskRow.
  const rowContent = (
    <ListItem
      holdProgress={holdFill.progress}
      // HOUP-925 (Guy's pick A): a tap opens the one to-do sheet, which shows
      // the whole title, the details and the comments. A to-do with a linked
      // checklist opens just its checklist in place instead (as before, Guy
      // Dec 14). Only Done, the swipes and the lift's moves change the to-do,
      // so a stray tap changes nothing.
      onPress={checklist ? () => setShowChecklist((v) => !v) : openSheet}
      accessibilityRole="button"
      accessibilityHint={checklist ? 'Opens the checklist' : 'Opens the to-do'}
      className={cn(focused && 'bg-primary/10')}
    >
      <ListItemLeading>
        <DoneTick play={exit.pendingDone}>
          <Pressable
            onPress={() => {
              if (task.done) {
                haptics.select();
                onToggleComplete(task);
              } else if (exit.phase === 'done-settling') {
                haptics.select();
                exit.cancelComplete();
              } else {
                exit.startComplete();
              }
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: task.done || exit.pendingDone }}
            accessibilityLabel={task.done ? 'Mark as not done' : 'Mark as done'}
            hitSlop={8}
            className={roundCheck ? 'items-center justify-center' : `h-4 w-4 items-center justify-center rounded-full ${task.done || exit.pendingDone ? 'bg-success' : 'border border-border'}`}
            style={roundCheck?.(task.done || exit.pendingDone).box}
          >
            {(task.done || exit.pendingDone) && (
              <DonePop play={exit.pendingDone}>
                {roundCheck ? <Check size={13} strokeWidth={3.5} color={roundCheck(true).check} /> : <Check size={10} className="text-success-foreground" />}
              </DonePop>
            )}
          </Pressable>
        </DoneTick>
      </ListItemLeading>

      <ListItemContent>
        <ListItemTitle justMe={!!task.private}>
          <ScratchOff done={task.done || exit.pendingDone} animate={exit.pendingDone}>
            <ListItemTitleText>{task.title}</ListItemTitleText>
          </ScratchOff>
          {!task.done && <PopKeywordMark text={task.title} />}
        </ListItemTitle>

        <ListItemMeta>
          {task.due_date && (
            // HOUP-283: tap toggles relative<->absolute display (persisted,
            // app-wide via `dateDisplayMode$`); editing the date itself moved
            // to long-press -> main menu -> Due (the guided chip/scroll-field
            // picker) since a sticky inline editor had no RN click-outside to
            // dismiss/commit it.
            <Pressable
              onPress={toggleDateDisplayMode}
              accessibilityRole="button"
              accessibilityLabel="Toggle due date display"
              hitSlop={8}
              className="flex-row items-center"
            >
              {/* H2: only the day word takes the status hue; the time stays muted. */}
              <Text className={`text-caption font-medium ${due?.className ?? 'text-muted-foreground'}`}>
                {dateDisplayMode === 'absolute' ? absoluteDateLabel(task.due_date) : due ? due.label : absoluteDateLabel(task.due_date)}
              </Text>
              {task.due_time ? (
                <Text className="font-mono text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                  {` · ${formatTime(task.due_time)}`}
                </Text>
              ) : null}
            </Pressable>
          )}
          {task.recurrence_days != null && (
            <View className="flex-row items-center gap-1">
              <Repeat size={11} className={blockInk ? undefined : 'text-muted-foreground'} {...(blockInk ? { color: blockInk } : null)} />
              <Text className="text-caption text-muted-foreground">{repeatValueLabel(task)}</Text>
            </View>
          )}
          {/* Medium is the default, so the row only names High or Low. */}
          {priority !== 'medium' ? (
            <Text className={`text-caption font-medium ${PRIORITY_META[priority]}`}>{PRIORITY_LABEL[priority]}</Text>
          ) : null}
          {reminderOrigin ? (
            <Pressable onPress={() => router.push(reminderOrigin.route)} className="flex-row items-center gap-1">
              <ChevronRight size={11} className={blockInk ? undefined : 'text-muted-foreground'} {...(blockInk ? { color: blockInk } : null)} />
              <Text className="text-caption text-muted-foreground">from {reminderOrigin.label}</Text>
            </Pressable>
          ) : (
            task.template_key &&
            !reminder && (
              <View className="flex-row items-center gap-1">
                <Sparkles size={11} className={blockInk ? undefined : 'text-muted-foreground'} {...(blockInk ? { color: blockInk } : null)} />
                <Text className="text-caption text-muted-foreground">Moving</Text>
              </View>
            )
          )}
        </ListItemMeta>
        {!task.done && !!waitingLabel && <WaitingSticker label={waitingLabel} />}

        {/* Portal line (Hearth PC): comments + (when linked) the checklist are
            the row's "nouns with a destination" — tappable chips opening an
            expandable panel under the row. Both neutral-tone: they open in
            place rather than navigating away (Hearth PC5). */}
        <PortalChipRow chips={portalChips} />

        {!!task.notes && (
          <Text numberOfLines={2} className="text-caption text-muted-foreground">
            {task.notes}
          </Text>
        )}

        {/* HOUP-894 (badge B): the newest comment under the row; a tap opens the comments sheet. */}
        {commentLine && <CommentLine {...commentLine} onOpen={openComments} />}
      </ListItemContent>

      <ListItemTrailing>
        {exit.phase === 'done-settling' ? <DoneStamp quiet /> : null}
        <PopMineIn id={task.id} who={task.assigned_to}>
          <AssigneePicker
            value={task.assigned_to}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            currentUserId={currentUserId}
            onChange={(userId) => onReassign(task, userId || null)}
            isPrivate={!!task.private}
            onTogglePrivate={onTogglePrivate && canTogglePrivate(task, currentUserId) ? () => onTogglePrivate(task) : undefined}
          />
        </PopMineIn>
      </ListItemTrailing>
    </ListItem>
  );

  return (
    <>
      <Animated.View style={exit.animatedStyle}>
        {task.done ? (
          <SwipeActions key="done"
            onSwipeRight={() => {
              haptics.select();
              onToggleComplete(task);
            }}
            right={UNDO_CFG}
            onLongPress={openSheet}
            onHoldStart={holdFill.start}
            onHoldEnd={holdFill.stop}
          >
            {rowContent}
          </SwipeActions>
        ) : (
          <SwipeActions key="open"
            onSwipeRight={exit.startComplete}
            onSwipeLeft={() => setShowSnooze(true)}
            right={DONE_CFG}
            left={SNOOZE_CFG}
            // Pop's peel line: Done on one side (Guy, Dec 11: no Mine), Tomorrow then Later
            // on the other. The first of each is still the one-move finish.
            rightLine={[
              { label: 'Done', kind: 'done', icon: (c) => <Check size={16} strokeWidth={3} color={c} />, onPress: exit.startComplete, onPeel: () => onToggleComplete(task) },
            ]}
            leftLine={[
              { label: 'Tomorrow', kind: 'tomorrow', icon: (c) => <CornerUpRight size={16} strokeWidth={2.5} color={c} />, onPress: () => exit.startSnooze('1d') },
              { label: 'Later', kind: 'more', icon: (c) => <Clock size={16} strokeWidth={2.5} color={c} />, onPress: () => setShowSnooze(true) },
            ]}
            liftActs={liftActs}
            liftId={task.id}
            onLongPress={openSheet}
            onHoldStart={holdFill.start}
            onHoldEnd={holdFill.stop}
          >
            {rowContent}
          </SwipeActions>
        )}
      </Animated.View>

      {showSnooze && (
        <SnoozeUndercard
          options={SNOOZE_OPTIONS}
          onPick={(dur) => {
            setShowSnooze(false);
            if (dur === 'date') setSnoozeDateOpen(true);
            else exit.startSnooze(dur);
          }}
          onClose={() => setShowSnooze(false)}
        />
      )}
      <SnoozeDatePicker open={snoozeDateOpen} onClose={() => setSnoozeDateOpen(false)} onPick={(dur) => exit.startSnooze(dur)} />

      {checklist && showChecklist && (
        <ListItemBody expanded={showChecklist}>
          <TaskChecklistPanel
            checklist={checklist}
            items={checklistItems}
            currentUserId={currentUserId}
            onOpenFull={() => router.push(`/checklists/${checklist.id}` as Href)}
          />
        </ListItemBody>
      )}

    </>
  );
}

// HOUP-221: compact hero-dashboard anatomy, ported from web's
// HeroTaskRow (apps/web/src/app/tasks/task-row.tsx:1140-1409) — the Home
// screen's agenda used to render the full `TaskRow` above (checkbox,
// inline title/notes editing, Comments/Checklist portal chips), which is
// the /tasks-page anatomy, not the dashboard's. This row drops the
// checkbox and inline editors in favor of a tinted type-icon square
// (Check+success once done), a "Done · swipe to undo" done-meta,
// and an inline sourceLabel/completionLabel/ChecklistMeter line — but
// reuses the exact same gesture primitives as `TaskRow` (SwipeActions,
// useRowExit, useHoldFill, SnoozeUndercard, ListItemBody +
// TaskChecklistPanel): same state machine, different anatomy only.
// Hearth v2 (Feed): a hub row leads with its section's identity tile
// (core heroItemSectionId) instead of a type chip; a plain reminder keeps an
// alarm glyph on the Tasks tile so it still reads as a reminder.
function heroRowIcon(item: HeroItem, sectionId: string): typeof Check {
  if (sectionId === 'household') return item.type === 'reminder' ? AlarmClock : ListTodo;
  return sectionIconFor(sectionId);
}

export interface HeroTaskRowProps {
  /** task/reminder hero item — `item.task` must be present. */
  item: HeroItem;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  currentUserId: string | null;
  onToggleComplete: (task: HouseholdTask) => void;
  onEdit: (task: HouseholdTask) => void;
  onDelete: (task: HouseholdTask) => void;
  onSnooze: (task: HouseholdTask, dur: SnoozeDuration) => void;
  onReassign: (task: HouseholdTask, userId: string | null) => void;
  /** Switches a to-do between Just me and shared (use-task-privacy.ts); omit to hide it. */
  onTogglePrivate?: (task: HouseholdTask) => void;
  onPriorityChange: (task: HouseholdTask, priority: Priority) => void;
  onRecurrenceChange: (task: HouseholdTask, repeat: TaskRepeatFields) => void;
  onFieldChange: (task: HouseholdTask, field: 'title' | 'due_date' | 'notes', value: string) => void;
  /** FLUX-1565 parity: task.linked_checklist_id → checklist, for the inline expand panel. */
  checklistsById?: Record<string, Checklist>;
  checklistItemsByChecklistId?: Record<string, ChecklistTaskItem[]>;
}

function HeroTaskRowView({
  item,
  groupMembers,
  memberProfiles,
  currentUserId,
  onToggleComplete,
  onEdit,
  onDelete,
  onSnooze,
  onReassign,
  onTogglePrivate,
  onPriorityChange,
  onRecurrenceChange,
  onFieldChange,
  checklistsById,
  checklistItemsByChecklistId,
}: HeroTaskRowProps) {
  const router = useRouter();
  const task = item.task!;
  const priority = (task.priority ?? 'medium') as Priority;

  const [showChecklist, setShowChecklist] = React.useState(false);
  const [showSnooze, setShowSnooze] = React.useState(false);
  const [snoozeDateOpen, setSnoozeDateOpen] = React.useState(false);

  const holdFill = useHoldFill(LONG_PRESS_MS);
  // Modules: a bill or document reminder shown while Tasks isn't (task-modules.ts).
  // A tap opens its screen (onEdit routes to item.opensAt) and ticking done is
  // its only task action: no hold menu, snooze or assignee picker.
  const opensElsewhere = !!item.opensAt;

  // FLUX-1565: the linked checklist (if any) — drives the row's inline
  // expand/collapse tap behavior (mirrors TaskRow above).
  // Modules: the panel, progress and "Add checklist" need Tasks and Checklists (module-features.ts).
  const checklistsOn = useModules().feature('tasks.checklists');
  const checklist = checklistsOn && task.linked_checklist_id ? checklistsById?.[task.linked_checklist_id] : undefined;
  const checklistItems = checklist ? checklistItemsByChecklistId?.[checklist.id] ?? [] : [];

  const exit = useRowExit<SnoozeDuration>(
    () => onToggleComplete(task),
    (dur) => onSnooze(task, dur)
  );
  // Hold (and the lift's More) opens the one to-do sheet, the same one a tap
  // or search opens (HOUP-741). The old quick menu is gone.
  const openSheet = () => {
    haptics.commit();
    onEdit(task);
  };
  // Pop: the moves a held row shows around it once it has lifted (ui pop-lift.tsx).
  const liftActs: LiftAct[] = [
    { key: 'done', label: 'Done', kind: 'done', icon: (color) => <Check size={17} strokeWidth={3} color={color} />, leave: 'stamp', onPress: () => onToggleComplete(task), onOwn: exit.startComplete },
    { key: 'tomorrow', label: 'Tomorrow', kind: 'tomorrow', icon: (color) => <CornerUpRight size={17} strokeWidth={2.5} color={color} />, leave: 'carry', carryTo: 'tomorrow', onPress: () => onSnooze(task, '1d'), onOwn: () => exit.startSnooze('1d') },
    // HOUP-892: Comment in place of Mine, as on the list row above.
    { key: 'comment', label: 'Comment', kind: 'comment', icon: (color) => <MessageSquare size={17} strokeWidth={2.5} color={color} />, onPress: () => openCommentsSheet({ kind: 'task', entityId: task.id, title: task.title, privacy: { private: task.private, owner: task.assigned_to } }) },
    { key: 'more', label: 'More', kind: 'more', icon: (color) => <Ellipsis size={17} strokeWidth={2.5} color={color} />, onPress: () => openSheet() },
  ];
  const isDone = task.done || exit.pendingDone;

  React.useEffect(() => {
    if (task.done) exit.cancelComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.done]);
  React.useEffect(() => {
    if (exit.phase === 'snoozing') exit.cancelComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.due_date, task.due_time]);


  const tileSection = heroItemSectionId(item);
  const Icon = heroRowIcon(item, tileSection);
  // Hearth v2 (Feed): the day header names the day, so the row only adds a
  // time or how late it is (core feedRowWhen); mirrors web's HeroTaskRow.
  const when = feedRowWhen(item, useToday());

  // HOUP-925 (Guy's pick A): a tap opens the one to-do sheet (or the item
  // where it lives). It never ticks or un-ticks: a done row undoes on purpose,
  // by swiping it back, from the sheet's "Mark not done", or the Done toast's
  // Undo. A to-do with a linked checklist opens just its checklist in place,
  // as it did before the sheet (Guy, Dec 14); its meter does the same.
  const handlePress = () => {
    if (opensElsewhere) {
      onEdit(task);
      return;
    }
    if (checklist) {
      setShowChecklist((v) => !v);
      return;
    }
    openSheet();
  };

  const rowContent = (
    <ListItem holdProgress={holdFill.progress} onPress={handlePress} className="gap-3 py-2.5">
      <ListItemLeading className="mt-0">
        <DoneTick play={exit.pendingDone} face={isDone ? TILE_FACE_DONE : TILE_FACE}>
          <LeadingTile sectionId={tileSection} Icon={isDone ? Check : Icon} keyword={isDone ? null : item.title} />
        </DoneTick>
      </ListItemLeading>
      <ListItemContent>
        {/* A Just me row's lock sits outside the done line, as on the Tasks row. Only a
            private row pays for the outer title (Speed rules: views and hooks per row). */}
        {task.private ? (
          <ListItemTitle justMe>
            <ScratchOff done={isDone} animate={exit.pendingDone}>
              <ListItemTitle>{item.title}</ListItemTitle>
            </ScratchOff>
          </ListItemTitle>
        ) : (
          <ScratchOff done={isDone} animate={exit.pendingDone}>
            <ListItemTitle>{item.title}</ListItemTitle>
          </ScratchOff>
        )}
        <ListItemMeta>
          {isDone ? (
            <Text className="text-caption text-muted-foreground">Done · swipe to undo</Text>
          ) : (
            <>
              {when && (
                <Text
                  className={cn('text-caption', when.kind === 'overdue' ? 'text-destructive' : 'font-mono text-muted-foreground')}
                  style={when.kind === 'time' ? { fontVariant: ['tabular-nums'] } : undefined}
                >
                  {when.kind === 'overdue' ? when.text : formatTime(when.time)}
                </Text>
              )}
              {rowSourceLabel(item) ? <Text className="text-caption text-muted-foreground">{rowSourceLabel(item)}</Text> : null}
              {checklistsOn && item.completionLabel && (
                <Pressable
                  onPress={checklist ? () => setShowChecklist((v) => !v) : undefined}
                  disabled={!checklist}
                  accessibilityRole={checklist ? 'button' : undefined}
                  accessibilityLabel={checklist ? 'Open the checklist' : undefined}
                  hitSlop={8}
                  className="flex-row items-center gap-1.5"
                >
                  <Text className="text-data-fragment text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                    {item.completionLabel}
                  </Text>
                  {item.completionRatio && item.completionRatio.total > 0 && (
                    <ChecklistMeter done={item.completionRatio.done} total={item.completionRatio.total} />
                  )}
                </Pressable>
              )}
              {priority !== 'medium' ? (
                <Text className={cn('text-caption font-medium', PRIORITY_META[priority])}>{PRIORITY_LABEL[priority]}</Text>
              ) : null}
            </>
          )}
        </ListItemMeta>
      </ListItemContent>
      <ListItemTrailing>
        {exit.phase === 'done-settling' ? <DoneStamp quiet /> : null}
        <PopMineIn id={task.id} who={task.assigned_to}>
          {opensElsewhere ? (
            assigneesOf(task).length > 1 ? (
              <AvatarStack ids={assigneesOf(task)} profiles={memberProfiles} size={22} max={2} />
            ) : task.assigned_to ? (
              <Avatar userId={task.assigned_to} profiles={memberProfiles} size={22} ringed={task.assigned_to === currentUserId} />
            ) : null
          ) : (
            <AssigneePicker
              value={task.assigned_to}
              people={assigneesOf(task)}
              groupMembers={groupMembers}
              memberProfiles={memberProfiles}
              currentUserId={currentUserId}
              onChange={(userId) => onReassign(task, userId || null)}
              isPrivate={!!task.private}
              onTogglePrivate={onTogglePrivate && canTogglePrivate(task, currentUserId) ? () => onTogglePrivate(task) : undefined}
            />
          )}
        </PopMineIn>
      </ListItemTrailing>
    </ListItem>
  );

  return (
    <>
      <Animated.View style={exit.animatedStyle}>
        {task.done ? (
          <SwipeActions key="done"
            onSwipeRight={() => {
              haptics.select();
              onToggleComplete(task);
            }}
            right={UNDO_CFG}
            onLongPress={opensElsewhere ? undefined : openSheet}
            onHoldStart={opensElsewhere ? undefined : holdFill.start}
            onHoldEnd={opensElsewhere ? undefined : holdFill.stop}
          >
            {rowContent}
          </SwipeActions>
        ) : (
          <SwipeActions key="open"
            onSwipeRight={exit.startComplete}
            onSwipeLeft={opensElsewhere ? undefined : () => setShowSnooze(true)}
            right={DONE_CFG}
            left={opensElsewhere ? undefined : SNOOZE_CFG}
            rightLine={[
              { label: 'Done', kind: 'done', icon: (c) => <Check size={16} strokeWidth={3} color={c} />, onPress: exit.startComplete, onPeel: () => onToggleComplete(task) },
            ]}
            leftLine={
              opensElsewhere
                ? undefined
                : [
                    { label: 'Tomorrow', kind: 'tomorrow', icon: (c) => <CornerUpRight size={16} strokeWidth={2.5} color={c} />, onPress: () => exit.startSnooze('1d') },
                    { label: 'Later', kind: 'more', icon: (c) => <Clock size={16} strokeWidth={2.5} color={c} />, onPress: () => setShowSnooze(true) },
                  ]
            }
            liftActs={opensElsewhere ? undefined : liftActs}
            liftId={task.id}
            onLongPress={opensElsewhere ? undefined : openSheet}
            onHoldStart={opensElsewhere ? undefined : holdFill.start}
            onHoldEnd={opensElsewhere ? undefined : holdFill.stop}
          >
            {rowContent}
          </SwipeActions>
        )}
      </Animated.View>

      {showSnooze && (
        <SnoozeUndercard
          options={SNOOZE_OPTIONS}
          onPick={(dur) => {
            setShowSnooze(false);
            if (dur === 'date') setSnoozeDateOpen(true);
            else exit.startSnooze(dur);
          }}
          onClose={() => setShowSnooze(false)}
        />
      )}
      <SnoozeDatePicker open={snoozeDateOpen} onClose={() => setSnoozeDateOpen(false)} onPick={(dur) => exit.startSnooze(dur)} />

      {checklist && showChecklist && (
        <ListItemBody expanded={showChecklist}>
          <TaskChecklistPanel
            checklist={checklist}
            items={checklistItems}
            currentUserId={currentUserId}
            onOpenFull={item.checklistHref ? () => router.push(item.checklistHref as Href) : undefined}
          />
        </ListItemBody>
      )}

    </>
  );
}

/** Draws again only when its own to-do changes (ui memoRow), not on every render of its screen. */
export const TaskRow = memoRow(TaskRowView);

/** Draws again only when its own to-do changes (ui memoRow), not on every render of its screen. */
export const HeroTaskRow = memoRow(HeroTaskRowView);
