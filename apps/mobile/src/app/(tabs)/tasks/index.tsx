// HOUP-81: native Tasks — live data via HOUP-86's native StoreEnvironment +
// useDataCache() provider. Reuses @homeup/core's household-tasks bucketing/
// recurrence and the Legend store verbatim (HOUP-73).
//
// HOUP-120 closed the parity gaps this file's header used to list (hold
// quick-edit menu, assignee reassignment, snooze, inline title/date/notes
// editing, free-form recurrence) — see @/features/tasks/task-row.tsx and
// household-task-modal.tsx.
//
// HOUP-121 closed the list-controls gap: fuzzy search (promoted to
// @homeup/core so it's shared with web), an All/Mine/Private filter, a Date/Person
// grouping switch (adds the "By person" view), a richer "open · overdue ·
// done" lede, a Completed filter chip in the controls cluster, distinct
// empty-vs-no-match states, and deep-link focus (scroll + highlight).
//
// HOUP-122 closed the remaining moving-specific gap: the moving-template
// generator (header action sheet + empty-state CTA), the dismissible move-in
// countdown header, and the out-of-sync "Update dates" banner + manual
// Refresh — ported from apps/web/src/app/tasks/page.tsx.
//
// HOUP-123 closes the last parity gap: the Comments + Checklist N/M portal
// chips (checklistsById/checklistItemsByChecklistId derivation mirrors
// apps/web/src/app/tasks/page.tsx's own — see @/features/tasks/task-row.tsx).
//
// HOUP-206: ScrollView -> FlashList. Scroll-restore-to-focused-row now goes
// through FlashListRef.scrollToIndex instead of a measure()+scrollTo() UI-thread
// worklet, so the `useAnimatedRef`/`useScrollViewOffset`/`measure` reanimated
// coupling this file used to have is gone — that coupling existed only to convert
// measure()'s page-relative delta into a content-relative scroll target, a
// non-issue once the target is addressed by flattened-data index instead of a
// live-measured ref.
import { pageReady, type TaskGroupBy, useHelperOn, useTasksPage } from '@homeup/core';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ListChecks,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from '@homeup/ui/src/icons';
import {
  Text,
  Button,
  Card,
  EmptyState,
  LeadingTile,
  ScreenBackground,
  SectionSearchBar,
  SegmentedControl,
  cn,
  closeOpenPeelLine,
  type SegmentOption,
  haptics,
  GroupLabel,
  PopOnBlock,
  PopRowFrameContext,
  useThemeMaterial as useTaskMaterial,
  type PopRowFrame,
  SkeletonPage,
  PageHead,
} from '@homeup/ui';
import {
  useEntityCommentCounts,
  type HouseholdTask,
  TASK_WHO_FILTERS,
  type TaskWhoFilter,
  localDateISO as taskTodayISO,
  memberColors as taskMemberColors,
  taskDueTone,
} from '@homeup/core';
// Direct path: the barrel deliberately doesn't export client hooks (they break
// apps/web's server-route builds — see core/src/index.ts).
import { useFoldedBarClearance } from '@/components/folded-bar';
import { PageList, PageListTop } from '@/components/page-scroll';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { TaskRow } from '@/features/tasks/task-row';
import { HouseholdTaskModal } from '@/features/tasks/household-task-modal';
import { TasksActionSheet } from '@/features/tasks/tasks-action-sheet';
import { useModuleSettingsSheet } from '@/features/settings/module-settings-sheet';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { perfMark } from '@/lib/perf-log';
import { whyRender } from '@/lib/why-render';
import { isFlagParamSet } from '@/lib/route-params';
import { TaskQuickAdd } from '@/features/tasks/task-quick-add';
import { isWaitingHeld, wasJustAdded } from '@homeup/core';
import { ArriveView, DropIn, ListSlice, RowHost, flattenGroups, groupFrameClass, usePopGroupFrame, rowSpacingClassName, useListCards, type SectionRow, type SectionTone } from '@homeup/ui';
import { CommentLink } from '@/components/comment-link';
import { FirstSteps } from '@/components/first-steps';
import { migrateFromSecureStore } from '@/lib/local-prefs';

const WHO_OPTIONS: SegmentOption<TaskWhoFilter>[] = TASK_WHO_FILTERS.map((o) => ({ value: o.value, label: o.label }));
const GROUP_OPTIONS: SegmentOption<TaskGroupBy>[] = [
  { value: 'date', label: 'Date', icon: <CalendarDays size={13} className="text-muted-foreground" /> },
  { value: 'person', label: 'Person', icon: <Users size={13} className="text-muted-foreground" /> },
];

// Section-header accent per tone.

const TONE_CLASS: Record<SectionTone, string> = {
  primary: 'text-primary',
  destructive: 'text-destructive',
  warning: 'text-warning',
  muted: 'text-muted-foreground',
  success: 'text-success',
};

// HOUP-206: this screen's original ScrollView rhythm (`gap-5` between sections,
// `gap-2` header-to-frame) differs from documents/index.tsx's `gap-4`/`gap-1.5` —
// pass explicit overrides to `rowSpacingClassName` rather than its defaults.
const ROW_SPACING = { groupGap: 'mt-5', headerGap: 'mt-2' };

/** The page's head: how many are open (Hearth H1), with search, the occasional actions and Add beside its name. */
function TasksHead({ openCount, overdueCount, doneCount, hasTasks, searchOn, onToggleSearch, onOpenActionSheet, onAddTask }: {
  openCount: number;
  overdueCount: number;
  doneCount: number;
  hasTasks: boolean;
  searchOn: boolean;
  onToggleSearch: () => void;
  onOpenActionSheet: () => void;
  onAddTask: () => void;
}) {
  return (
    <PageHead
      title="Tasks"
      actions={
        <>
          {hasTasks && (
            <Pressable
              onPress={onToggleSearch}
              accessibilityRole="button"
              accessibilityLabel="Search tasks"
              accessibilityState={{ selected: searchOn }}
              className={`h-11 w-11 items-center justify-center rounded-lg border ${
                searchOn ? 'border-primary/40 bg-primary/15' : 'border-border bg-muted'
              }`}
            >
              <Search size={16} className={searchOn ? 'text-primary' : 'text-muted-foreground'} />
            </Pressable>
          )}
          {/* Overflow — occasional actions (refresh, generate) live here, not the primary row */}
          <Pressable
            onPress={onOpenActionSheet}
            accessibilityRole="button"
            accessibilityLabel="More actions"
            className="h-11 w-11 items-center justify-center rounded-lg border border-border bg-muted"
          >
            <MoreHorizontal size={16} className="text-muted-foreground" />
          </Pressable>
          <Button size="sm" onPress={onAddTask}>
            <Plus size={14} className="text-primary-foreground" />
            <Text className="text-sm font-medium text-primary-foreground">Add</Text>
          </Button>
        </>
      }
      value={openCount}
      label="open"
      caption={
        overdueCount > 0 || doneCount > 0 ? (
          <>
            {overdueCount > 0 && <Text className="text-caption text-destructive">{overdueCount} overdue</Text>}
            {overdueCount > 0 && doneCount > 0 && ' · '}
            {doneCount > 0 && `${doneCount} done`}
          </>
        ) : undefined
      }
    />
  );
}

type TasksPage = ReturnType<typeof useTasksPage>;

interface TasksListHeaderProps {
  hasTasks: boolean;
  filters: TasksPage['filters'];
  moving: TasksPage['moving'];
  groupId: string | undefined;
  onQuickAdd: (task: HouseholdTask) => void;
}

/** HOUP-206: the countdown and out-of-sync banners, search, filters
 * and quick-add, hoisted into `FlashList`'s `ListHeaderComponent` so they scroll with
 * content. Passed as a memoized element (never an inline closure) — see the `listHeader`
 * memo below — so the search bar and quick-add `Input`s never remount mid-type. */
function TasksListHeader({ hasTasks, filters, moving, groupId, onQuickAdd }: TasksListHeaderProps) {
  const { search, showDone } = filters;
  const { countdown, outOfSyncCount } = moving;
  const updating = moving.busy === 'dates';
  return (
    <PageListTop>

      {/* Countdown header (only when a move-in date is set + not dismissed) */}
      {countdown && (
        // Hearth v2 (H2): a neutral card with the Tasks tile; coral is for controls.
        <Card className="flex-row items-center gap-3 rounded-3xl px-4 py-3">
          <LeadingTile sectionId="household" Icon={CalendarClock} size="md" />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-semibold text-foreground">{countdown.label}</Text>
            <Text className="text-xs text-muted-foreground">{countdown.sub}</Text>
          </View>
          <Pressable
            onPress={moving.dismissCountdown}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
            className="shrink-0 rounded-md p-1"
          >
            <X size={16} className="text-muted-foreground" />
          </Pressable>
        </Card>
      )}

      {/* Out-of-sync offer — move-in date changed since template tasks were generated */}
      {outOfSyncCount > 0 && (
        <View className="flex-row flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3">
          <View className="min-w-0 flex-shrink flex-row items-center gap-2">
            <AlertTriangle size={16} className="shrink-0 text-warning" />
            <Text className="text-sm text-warning">
              {outOfSyncCount} moving task{outOfSyncCount === 1 ? '' : 's'} {outOfSyncCount === 1 ? 'is' : 'are'} dated for a
              different move-in date.
            </Text>
          </View>
          <Pressable
            onPress={moving.updateDates}
            disabled={updating}
            accessibilityRole="button"
            className="rounded-lg border border-warning/40 bg-warning/20 px-3 py-1.5"
            style={updating ? { opacity: 0.5 } : undefined}
          >
            <Text className="text-sm font-medium text-warning">{updating ? 'Updating…' : 'Update dates'}</Text>
          </Pressable>
        </View>
      )}

      {/* Search — revealed from the header search icon (or whenever a query is active) */}
      {hasTasks && (filters.searchOpen || search) && (
        <SectionSearchBar value={search} onChange={filters.setSearch} placeholder="Search tasks…" autoFocus />
      )}

      {/* Filters + grouping (H5: controls live with what they control).
          HOUP-173: both controls use `fitContent` so they size to their
          own labels instead of each stretching to a full-width row — all
          three controls now share one line before content. */}
      <ArriveView className="flex-row items-center gap-2">
        <SegmentedControl
          options={WHO_OPTIONS}
          value={filters.who}
          onChange={filters.setWho}
          accessibilityLabel="All, mine or private"
          fitContent
        />
        <SegmentedControl
          options={GROUP_OPTIONS}
          value={filters.groupBy}
          onChange={filters.setGroupBy}
          accessibilityLabel="Group by"
          fitContent
        />
        <Pressable
          onPress={() => {
            haptics.select();
            filters.toggleDone();
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: showDone }}
          className={`rounded-full border px-3 py-1 ${
            showDone ? 'border-success/30 bg-success/15' : 'border-border bg-muted'
          }`}
        >
          <Text className={`text-xs font-medium ${showDone ? 'text-success' : 'text-muted-foreground'}`}>
            Completed
          </Text>
        </Pressable>
      </ArriveView>

      {/* Quick-add: the one-line add (task-quick-add.tsx), also on Home's day headings. */}
      {groupId && (
        <ArriveView>
          <TaskQuickAdd groupId={groupId} onAdd={onQuickAdd} />
        </ArriveView>
      )}
    </PageListTop>
  );
}

export default function TasksSectionScreen() {
  const popFrame = usePopGroupFrame();
  // Pop: Tasks rows take Home's due colours and person pill (Guy's pick, Dec 7).
  // HOUP-240: fires on every mount, including react-freeze re-mounting this
  // screen's subtree on unfreeze.
  perfMark('tasks:render');
  const insets = useSafeAreaInsets();
  const dataCache = useDataCache();
  const { group, currentUserId, groupMembers, memberProfiles, userSettings, loading: cacheLoading } = dataCache;
  const memberIds = React.useMemo(() => groupMembers.map((m) => m.user_id), [groupMembers]);
  whyRender('tasks', { dataCache, group, currentUserId, groupMembers, memberProfiles, cacheLoading });

  const focusParam = useLocalSearchParams<{ focus?: string }>().focus;
  const focusId = Array.isArray(focusParam) ? focusParam[0] : focusParam;
  const addParam = useLocalSearchParams<{ add?: string }>().add;
  const addRequested = isFlagParamSet(addParam);

  // The list, its groups and everything a row or the sheet does: one hook with the web page (core use-tasks-page.ts).
  const page = useTasksPage({ group, currentUserId, groupMembers, memberProfiles, userSettings, focusId });
  const { loaded, tasks, visible: visibleTasks, groups, row, filters, moving, sheet, openNew } = page;
  whyRender('tasks:stores', { tasks, loaded, groups, row });

  // HOUP-110: the widget's Tasks "+" deep-links here with ?add=1 (RemoteViews
  // has no text input, so it can only hand off to this screen's own add flow).
  // The flag is cleared once consumed: this screen now stays mounted between
  // visits (src/app/(tabs)), so a second widget tap would otherwise land on
  // an unchanged ?add=1 and open nothing.
  const router = useRouter();
  React.useEffect(() => {
    if (!addRequested) return;
    openNew();
    router.setParams({ add: undefined });
  }, [addRequested, router, openNew]);
  const [actionSheetOpen, setActionSheetOpen] = React.useState(false);
  // The Tasks helper lives in More, with its count (no badge in the head); the sheet reads its brief only while open.
  const helperOn = useHelperOn('household');
  const settings = useModuleSettingsSheet('household');

  // An install from before the kv-store kept the closed countdown in SecureStore.
  const { restoreDismissed } = moving;
  React.useEffect(() => {
    void migrateFromSecureStore('tasks.countdownDismissed').then((kept) => {
      if (kept) restoreDismissed(kept);
    });
  }, [restoreDismissed]);

  const listRef = React.useRef<FlashListRef<SectionRow<HouseholdTask>>>(null);

  // HOUP-185: one batched comment-count query for the whole filtered task
  // list, instead of each TaskRow firing its own head-count query on mount.
  // This screen is FlashList-virtualized (HOUP-206) so per-row queries were
  // already bounded to the visible window, but batching still avoids a
  // per-scroll "Comments" -> "Comments · N" flicker as new rows mount.
  // Keyed on the shown ids, sorted: a re-sort or a row edit no longer
  // refetches. Only the shown ids, so the bulk query's row caps go to the
  // rows on screen.
  const commentIdsKey = React.useMemo(() => visibleTasks.map((t) => t.id).sort().join(','), [visibleTasks]);
  const commentTaskIds = React.useMemo(() => (commentIdsKey ? commentIdsKey.split(',') : []), [commentIdsKey]);
  const taskCommentCounts = useEntityCommentCounts(
    getCurrentSupabaseClient(),
    'household_task_comments',
    'household_task_id',
    commentTaskIds
  );

  // HOUP-206: the groups as one FlashList data array. A folded group (Later)
  // keeps its header, which is its toggle; flattenGroups drops a header whose
  // group has no rows, so that one is pushed by hand.
  const flatData = React.useMemo<SectionRow<HouseholdTask>[]>(
    () =>
      groups.flatMap(({ id, label, tasks: rows, fold }) => {
        const header = { label, tone: id === 'overdue' ? ('destructive' as const) : ('muted' as const), count: rows.length };
        if (!fold) return flattenGroups<HouseholdTask>([{ header: { ...header, key: id }, rows }], (t) => t.id);
        return [
          { kind: 'group-header' as const, id: `group-header:${id}`, ...header },
          ...flattenGroups<HouseholdTask>([{ rows: fold.open ? rows : [] }], (t) => t.id),
        ];
      }),
    [groups]
  );
  const later = groups.find((g) => g.fold);

  // Each row's card, so a card's rows (and its label) move as one in the page's arrive (HOUP-783).
  const cards = useListCards(flatData);

  // Deep-link focus (/tasks?focus=<id>): scroll the focused row into view once
  // it's mounted. Index-based (FlashListRef.scrollToIndex) replaces the old
  // measure()+scrollTo() worklet, and lands the row just under the folded header.
  const barClearance = useFoldedBarClearance();
  React.useEffect(() => {
    if (!focusId) return;
    const timer = setTimeout(() => {
      const index = flatData.findIndex((row) => row.kind === 'row' && row.item.id === focusId);
      if (index >= 0) {
        listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0, viewOffset: -barClearance });
      }
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, loaded]);

  const { isNew } = page;
  const renderItem = React.useCallback<ListRenderItem<SectionRow<HouseholdTask>>>(
    ({ item, index }) => {
      const prev = index > 0 ? flatData[index - 1] : undefined;
      const spacing = rowSpacingClassName(prev, item, ROW_SPACING);
      if (item.kind === 'group-header' && later?.fold && item.id === `group-header:${later.id}`) {
        const { open, toggle } = later.fold;
        const Chevron = open ? ChevronDown : ChevronRight;
        return (
          <ListSlice card={cards.get(item.id) ?? item.id} className={cn('self-start', spacing)}>
            <Pressable
              onPress={toggle}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={open ? 'Hide later tasks' : 'Show later tasks'}
              hitSlop={8}
              className="flex-row items-center gap-1"
            >
              <Chevron size={12} className="text-muted-foreground" />
              <Text className={cn('cap-inscription text-[10.5px] font-medium uppercase tracking-[0.1em]', TONE_CLASS.muted)}>
                {item.label}
                {typeof item.count === 'number' && <Text className="text-muted-foreground"> ({item.count})</Text>}
              </Text>
            </Pressable>
          </ListSlice>
        );
      }
      if (item.kind === 'group-header') {
        return (
          <ListSlice card={cards.get(item.id) ?? item.id} className={spacing}>
            <GroupLabel count={typeof item.count === 'number' ? item.count : null} textClassName={TONE_CLASS[item.tone]}>
              {item.label}
            </GroupLabel>
          </ListSlice>
        );
      }
      const task = item.item;
      return (
        // The row's own drop in moves its frame, so the slice around it draws none.
        <ListSlice card={cards.get(item.id) ?? item.id} pos={item.pos} frame={false}>
        <DropIn id={task.id} when={isNew(task.id) || wasJustAdded(task.id)} style={popFrame(item.pos)} className={cn(groupFrameClass(item.pos), spacing)}>
          <RowHost pos={item.pos}>
          <TaskRowFrame task={task} pos={item.pos} memberIds={memberIds}>
          <TaskRow
            task={task}
            waitingLabel={row.waitingLabelOf(task)}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            currentUserId={currentUserId}
            focused={task.id === focusId}
            onToggleComplete={row.toggleDone}
            onEdit={row.edit}
            onDelete={row.remove}
            onSnooze={row.snooze}
            onReassign={row.reassign}
            onTogglePrivate={row.togglePrivate}
            onPriorityChange={row.setPriority}
            onRecurrenceChange={row.setRepeat}
            onFieldChange={row.setField}
            checklistsById={row.checklistsById}
            checklistItemsByChecklistId={row.checklistItemsByChecklistId}
            commentCount={taskCommentCounts.counts[task.id] ?? 0}
            latestComment={taskCommentCounts.latest[task.id]}
            onCommentsChanged={taskCommentCounts.refresh}
          />
        </TaskRowFrame>
          </RowHost>
        </DropIn>
        </ListSlice>
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flatData, later, row, focusId, groupMembers, memberProfiles, currentUserId, taskCommentCounts.counts, taskCommentCounts.refresh, cards]
  );

  // Stable memoized element (never an inline `() => <Header/>` closure) so the
  // search/quick-add TextInputs inside it never remount and lose focus mid-type.
  const listHeader = React.useMemo(
    () => (
      <TasksListHeader
        hasTasks={tasks.length > 0}
        filters={filters}
        moving={moving}
        groupId={group?.id}
        onQuickAdd={page.add}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      tasks.length, moving.countdown, moving.outOfSyncCount, moving.busy, page.add,
      filters.searchOpen, filters.search, filters.who, filters.groupBy, filters.showDone, group?.id,
    ]
  );

  const addingJobs = moving.busy === 'jobs';
  const emptyComponent = React.useMemo(
    () => (
      tasks.length > 0 ? (
        <Text className="px-1 py-8 text-center text-sm text-muted-foreground">No tasks match the current filters.</Text>
      ) : (
        <EmptyState icon={ListChecks} title="Nothing to do yet" description="Jobs for the house land here, with who is on them and when they are due. Type one in the box above.">
          <FirstSteps
            moduleId="household"
            add={moving.active ? { label: addingJobs ? 'Generating…' : 'Add the moving-in jobs', meta: 'A starter list for your move', icon: Sparkles, onPress: moving.addJobs, disabled: addingJobs } : undefined}
          />
        </EmptyState>
      )
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks.length, addingJobs, moving.active]
  );

  if (cacheLoading || !pageReady(loaded, tasks)) {
    return (
      <SkeletonPage />
    );
  }

  if (!group) {
    return <NoGroupScreen />;
  }

  // The search field sits under the head, at the page's top: from the folded bar the page goes back up to it, open.
  const toggleSearch = () => {
    const away = (listRef.current?.getAbsoluteLastScrollOffset() ?? 0) > barClearance;
    filters.setSearchOpen((v) => !v || away);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  return (
    <ScreenBackground>
      <CommentLink kind="task" items={tasks} />
      <PageList
        head={
          <TasksHead
            openCount={page.openCount}
            overdueCount={page.overdueCount}
            doneCount={page.doneCount}
            hasTasks={tasks.length > 0}
            searchOn={filters.searchOpen || !!filters.search}
            onToggleSearch={toggleSearch}
            onOpenActionSheet={() => setActionSheetOpen(true)}
            onAddTask={openNew}
          />
        }
        ref={listRef}
        data={flatData}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={emptyComponent}
        // An open peel line is put away as soon as the list moves.
        onScrollBeginDrag={closeOpenPeelLine}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 96,
        }}
      />

      <HouseholdTaskModal
        {...sheet}
        key={sheet.key}
        onCommentsChanged={taskCommentCounts.refresh}
        groupId={group.id}
        currentUserId={currentUserId}
        groupMembers={groupMembers}
        memberProfiles={memberProfiles}
      />

      <TasksActionSheet
        open={actionSheetOpen}
        onOpenChange={setActionSheetOpen}
        onRefresh={page.refresh}
        onGenerate={moving.addJobs}
        isGenerating={addingJobs}
        movingActive={moving.active}
        settings={settings.available ? settings : null}
        helperModule={helperOn ? 'household' : null}
      />
      {settings.sheet}
    </ScreenBackground>
  );
}

const FILL_RADIUS = 10;

/**
 * Pop: a Tasks row inside its list card takes the Home feed's colours (Guy's
 * pick, Dec 7): overdue fills pink-red, due today fills yellow, and the
 * person it is for wears the raised pill on the left edge. The row's swipe
 * layer paints the fill (SwipeActions reads this frame), so the colour
 * slides with the row. Other themes get nothing.
 */
function TaskRowFrame({ task, pos, memberIds, children }: { task: HouseholdTask; pos: string; memberIds: readonly string[]; children: React.ReactNode }) {
  const material = useTaskMaterial();
  const { look } = material;
  const tone = material.pop && !task.done && !isWaitingHeld(task) ? taskDueTone(task.due_date, taskTodayISO(new Date())) : null;
  const bandKey = material.pop ? taskMemberColors({ assignedTo: task.assigned_to, assignees: task.assignees }, memberIds).join(' ') : '';
  const fill = tone ? look[tone] : null;
  const top = pos === 'first' || pos === 'only';
  const bottom = pos === 'last' || pos === 'only';
  const frame = React.useMemo<PopRowFrame | null>(() => {
    if (!material.pop) return null;
    return {
      left: 22,
      right: 0,
      band: bandKey ? bandKey.split(' ') : null,
      ink: look.ink,
      sticker: fill
        ? {
            backgroundColor: fill,
            borderTopLeftRadius: top ? FILL_RADIUS : 0,
            borderTopRightRadius: top ? FILL_RADIUS : 0,
            borderBottomLeftRadius: bottom ? FILL_RADIUS : 0,
            borderBottomRightRadius: bottom ? FILL_RADIUS : 0,
          }
        : undefined,
      flat: true,
    };
  }, [material.pop, bandKey, look, fill, top, bottom]);
  if (!frame) return <>{children}</>;
  return (
    <PopRowFrameContext.Provider value={frame}>
      <PopOnBlock look={look.dark && fill ? look : null}>{children}</PopOnBlock>
    </PopRowFrameContext.Provider>
  );
}
