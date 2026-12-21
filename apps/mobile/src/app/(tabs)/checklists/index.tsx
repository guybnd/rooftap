// HOUP-79: native Checklists — live data via HOUP-86's native StoreEnvironment +
// useDataCache() provider. Reuses @homeup/core's checklists domain logic and all
// four Legend stores verbatim (HOUP-73) — no new core code beyond the
// useChecklistToggle/currency-helper promotions this ticket adds (see the
// approved plan). Faithful-but-focused port of
// apps/web/src/app/checklists/page.tsx: active/completed groups, type + date
// pills, a local completion meter, and "Start again" on completed runs.
//
// HOUP-208: ScrollView (via SectionScreen) -> FlashList. Active/completed
// groups flatten into one array via @homeup/ui's flattenGroups/SectionRow
// (the HOUP-205/206 pattern); this screen no longer uses the shared
// SectionScreen shell (its ScrollView doesn't compose with a screen-owned
// FlashList) — the lede/New button hoist into ListHeaderComponent instead,
// with ScreenBackground + safe-area padding applied directly, matching
// tasks/groceries/costs/appointments.
import * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useRouter, type Href } from 'expo-router';
import { ListChecks } from '@homeup/ui/src/icons';
import {
  AddButton,
  Text,
  EmptyState,
  HeroLede,
  ScreenBackground,
  ListSlice,
  flattenGroups,
  rowSpacingClassName,
  useListCards,
  type SectionRow, SkeletonPage
} from '@homeup/ui';
import {
  checklists$,
  checklistItems$,
  householdTasks$,
  useReconnectSync,
  useStoreHelpers,
  useStoreLoaded,
  useModules,
  cloneRun,
  buildLinkedTask,
  type Checklist,
  type ChecklistTaskItem,
  pageReady,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { ChecklistRow } from '@/features/checklists/checklist-row';
import { FirstSteps } from '@/components/first-steps';
import { useRows } from '@homeup/core';

export default function ChecklistsSectionScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { group, currentUserId, loading: cacheLoading } = useDataCache();
  // Modules: "Start again" re-links a dashboard to-do only with Tasks and
  // Checklists on (module-features.ts). Off: no task is read or written.
  const syncTask = useModules().feature('tasks.checklists');

  const lists$ = checklists$(group?.id);
  const items$ = checklistItems$(group?.id);
  const tasks$ = householdTasks$(syncTask ? group?.id : undefined);
  useReconnectSync(lists$);
  useReconnectSync(items$);
  useReconnectSync(tasks$);

  const { writeRow: writeList, patchRow: patchList } = useStoreHelpers(lists$, currentUserId);
  const { writeRow: writeItem } = useStoreHelpers(items$, currentUserId);
  const { writeRow: writeTask } = useStoreHelpers(tasks$, currentUserId);
  const storeLoaded = useStoreLoaded(lists$, items$);

  // useRows: the same rows until one really changes, so the memos below hold.
  const listRows = useRows(lists$);
  const lists = React.useMemo(
    () => [...listRows].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')),
    [listRows]
  );
  const allItems = useRows(items$);

  const itemsByList = React.useMemo(() => {
    const m = new Map<string, ChecklistTaskItem[]>();
    for (const it of allItems) {
      const arr = m.get(it.checklist_id) ?? [];
      arr.push(it);
      m.set(it.checklist_id, arr);
    }
    return m;
  }, [allItems]);

  const active = React.useMemo(() => lists.filter((l) => !l.completed_at), [lists]);
  const completed = React.useMemo(() => lists.filter((l) => l.completed_at), [lists]);

  // HOUP-208: flatten active/completed groups into one FlashList data array
  // (the HOUP-205/206 pattern).
  const flatData = React.useMemo<SectionRow<Checklist>[]>(
    () =>
      flattenGroups<Checklist>(
        [
          { rows: active },
          { header: completed.length > 0 ? { label: 'Completed', tone: 'muted' as const } : undefined, rows: completed },
        ],
        (l) => l.id
      ),
    [active, completed]
  );
  // Each row's card, so a card moves as one in the page's arrive (HOUP-783).
  const cards = useListCards(flatData);

  // "Start again": clone a completed list into a fresh unchecked run, archive
  // the source, re-link a dashboard to-do if it had one, and open the new run.
  const startAgain = React.useCallback((source: Checklist) => {
    const sourceItems = itemsByList.get(source.id) ?? [];
    const { checklist, items: freshItems } = cloneRun({
      source,
      items: sourceItems,
      scheduledDate: source.scheduled_date,
      createdBy: currentUserId,
    });
    writeList(checklist);
    freshItems.forEach(writeItem);
    if (syncTask && checklist.scheduled_date) {
      const task = buildLinkedTask({ checklist, createdBy: currentUserId });
      writeTask(task);
      patchList(checklist.id, { linked_task_id: task.id } as Partial<Checklist>);
    }
    patchList(source.id, { completed_at: new Date().toISOString() } as Partial<Checklist>);
    router.push(`/checklists/${checklist.id}` as Href);
  }, [itemsByList, currentUserId, writeList, writeItem, syncTask, writeTask, patchList, router]);

  // Stable between renders that change no row: FlashList then skips the rows.
  const renderItem = React.useCallback<ListRenderItem<SectionRow<Checklist>>>(({ item: row, index }) => {
    const prev = index > 0 ? flatData[index - 1] : undefined;
    const spacing = rowSpacingClassName(prev, row);
    if (row.kind === 'group-header') {
      return (
        <ListSlice card={cards.get(row.id) ?? row.id} className={spacing}>
          <Text className="cap-inscription px-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground">{row.label}</Text>
        </ListSlice>
      );
    }
    const list = row.item;
    return (
      <ListSlice card={cards.get(row.id) ?? row.id} pos={row.pos} className={spacing}>
        <ChecklistRow
          list={list}
          items={itemsByList.get(list.id) ?? []}
          onPress={() => router.push(`/checklists/${list.id}` as Href)}
          onStartAgain={list.completed_at ? () => startAgain(list) : undefined}
        />
      </ListSlice>
    );
  }, [flatData, cards, itemsByList, router, startAgain]);

  if (cacheLoading || !pageReady(storeLoaded, lists)) {
    return (
      <SkeletonPage />
    );
  }

  if (!group) {
    return <NoGroupScreen />;
  }

  const listHeader = (
    <View className="gap-4 pb-4">
      {/* H1: one lede. Hearth v2 (Pulse): the active count is a Hero number
          under the section's glow; New sits on the label row above it (§11
          section screen head). Rows never restate it. */}
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-micro-label uppercase text-muted-foreground">Checklists</Text>
        <AddButton onPress={() => router.push('/checklists/new' as Href)} accessibilityLabel="New checklist" />
      </View>
      <HeroLede
        value={active.length}
        label="active"
        caption={completed.length > 0 ? `${completed.length} done` : undefined}
      />
      {lists.length === 0 && (
        <EmptyState
          icon={ListChecks}
          title="No checklists yet"
          description="Lists you work through together: packing, hosting, moving in."
        >
          <FirstSteps moduleId="checklists" add={{ label: 'New checklist', onPress: () => router.push('/checklists/new' as Href) }} />
        </EmptyState>
      )}
    </View>
  );

  return (
    <ScreenBackground>
      <FlashList
        data={flatData}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 96,
        }}
      />
    </ScreenBackground>
  );
}
