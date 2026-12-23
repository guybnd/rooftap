// HOUP-88: native Home Setup — room-grouped moving-in checklist + budget.
// Faithful-but-focused port of apps/web/src/app/setup/page.tsx: lede +
// PulseTile strip, search/status/room/store/mine-only filters, room-grouped
// collapsible ListGroups with per-room quick-add, budget summary,
// select-mode bulk set-status/set-store/delete, starter-template seeding.
// Reuses @homeup/core's setupItems$ store + setup vocab verbatim. Comments
// (HOUP-128) is wired via the shared @homeup/ui EntityComments primitive,
// same as native tasks. HOUP-129 adds a Reorder mode (mutually exclusive
// with Select) that drags within a room via @homeup/ui's ReorderableList,
// sourced from the unfiltered rooms below — Move up/down in
// the overflow sheet remains as the non-gesture proof path.
//
// HOUP-207: browse path (Select mode included) now renders via `FlashList`,
// flattening room-header/item/quick-add rows into one array (`getItemType`
// per row kind) instead of ScrollView+.map() — real datasets no longer
// freeze on first paint. Reorder mode is UNCHANGED and stays on a plain
// `ScrollView` + per-room `ReorderableList`: that primitive's long-press
// gesture only claims the touch from a ScrollView ancestor (see
// reorderable-list.tsx's header comment), and never from a virtualized
// list, so the two modes are now two sibling top-level branches (FlashList
// vs ScrollView) instead of both living inside one ScrollView. The header
// controls (lede, filters, notices) and the trailing Budget Summary are
// shared between both branches via `SetupListHeader`/`SetupBudgetFooter`.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
// HOUP-318: per-group quick-add rows sit anywhere in the list, so the FlashList
// scrolls via the keyboard-aware scroll view (Costs precedent, HOUP-284).
import { ArrowUpDown, Check, ChevronDown, ChevronRight, X } from '@homeup/ui/src/icons';
import { Text, BottomSheet, Button, Card, FloatingBar, SegmentedControl, ListGroup, ListItem, ListItemContent, ListItemTitle, ListItemTrailing, ReorderableList, ScreenBackground, cn, SkeletonPage } from '@homeup/ui';
import { summarize, type SetupItem, useSetupPage, SETUP_PAGE_VIEWS, type SetupPageView, pageReady, setupMoney } from '@homeup/core';
import { useLocalSearchParams } from 'expo-router';
import { PageList, PageScroll } from '@/components/page-scroll';
import { useDataCache } from '@/lib/data-cache';
import { CareView } from '@/features/setup/care-view';
import { NoGroupScreen } from '@/components/no-group-screen';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { SetupItemCard } from '@/features/setup/setup-item-card';
import { useOpenLink } from '@/lib/use-open-link';
import { SetupItemSheet } from '@/features/setup/setup-item-sheet';
import { QuickAddRow } from '@/features/setup/quick-add-row';
import { SegmentedBar } from '@/features/setup/segmented-bar';
import { BulkActionsSheet } from '@/features/setup/bulk-actions-sheet';
import { ListSlice, type RowPos } from '@homeup/ui';
import { SetupHead, SetupListHeader, SetupBudgetFooter } from '@/features/setup/list-header';
import { CommentLink } from '@/components/comment-link';
import { FOCUS_SCROLL_DELAY_MS, FOCUS_SCROLL_MS, FocusTarget, useFocusId } from '@/components/focus-flash';

// HOUP-207: the browse-path flattened row union — one room produces a
// header row, its item rows (each carrying its room-local index so
// Move up/down still work), then an optional quick-add trailer row
// (omitted in Select mode, matching the pre-FlashList behavior).
type SetupRow =
  | { kind: 'room-header'; id: string; room: string; count: number; counts: Record<string, number>; est: number; outstanding: number; collapsed: boolean }
  | { kind: 'item'; id: string; item: SetupItem; room: string; localIndex: number; roomLength: number; pos: RowPos }
  | { kind: 'quick-add'; id: string; room: string };

// HOUP-207: reproduces the original ScrollView's `gap-2` (header→content)
// and `gap-4` (between room blocks) rhythm now that rows are flattened
// with no wrapping `View`s to carry gap spacing.
function setupRowSpacing(prev: SetupRow | undefined, current: SetupRow): string | undefined {
  if (!prev) return undefined;
  if (current.kind === 'room-header') return 'mt-4';
  if (prev.kind === 'room-header') return 'mt-2';
  if (current.kind === 'quick-add') return 'mt-2';
  return undefined;
}

export default function SetupSectionScreen() {
  const insets = useSafeAreaInsets();
  const { group, currentUserId, memberProfiles, groupMembers, loading: cacheLoading } = useDataCache();
  const supabase = getCurrentSupabaseClient();

  // The items, filters, rooms and changes are core useSetupPage, shared with the web; this screen only renders.
  const page = useSetupPage({ groupId: group?.id, currentUserId });
  const { items: allSetupItems, stores, addStore, filters, modes, rooms, roomNames, overall, storeTrip, bulk, sheet, starter, notice } = page;
  const { writeRow, patchRow, softDeleteRow, refreshComments, commentSummaries, docOf, setStatus, askDelete, move, edit } = page;
  const { search, setSearch, roomFilter, setRoomFilter, storeFilter, setStoreFilter, statusSegment, setStatusSegment, mineOnly, toggleMineOnly } = filters;
  const { collapsedRooms, toggleRoomCollapsed, selectMode, toggleSelectMode, selectedIds, toggleSelect, clearOrExitSelect, reorderMode, startReorder, exitReorder } = modes;
  const [roomPickerOpen, setRoomPickerOpen] = React.useState(false);
  const [storePickerOpen, setStorePickerOpen] = React.useState(false);
  // Home care (module `home-care`) is Setup's second view; a care reminder
  // opened from Home or a push lands on it through ?view=care.
  const viewParam = useLocalSearchParams<{ view?: string }>().view;
  const focusId = useFocusId();
  const listRef = React.useRef<FlashListRef<SetupRow>>(null);
  // Each room's quick-add text, kept while FlashList reuses its cell (QuickAddRow).
  const [quickAddDrafts] = React.useState(() => new Map<string, string>());
  const [view, setView] = React.useState<SetupPageView>(viewParam === 'care' ? 'care' : 'setup');
  React.useEffect(() => {
    if (viewParam === 'care') setView('care');
  }, [viewParam]);
  // A search hit opens its item, over the list when Home care was up.
  useOpenLink(
    'open',
    (id) => {
      setView('setup');
      edit(allSetupItems.find((i) => i.id === id)!);
    },
    { ready: (id) => allSetupItems.some((i) => i.id === id) },
  );
  const [bulkSheetOpen, setBulkSheetOpen] = React.useState(false);
  const bulkSet = (patch: Partial<SetupItem>) => {
    bulk.update(patch);
    setBulkSheetOpen(false);
  };

  // HOUP-207: browse-path flattening — one row array feeding FlashList,
  // matching HOUP-205/206's room-header + row union pattern.
  const flatData = React.useMemo<SetupRow[]>(() => {
    if (allSetupItems.length === 0) return [];
    const rows: SetupRow[] = [];
    for (const [room, roomItems] of rooms.entries()) {
      const collapsed = collapsedRooms.has(room);
      const roll = summarize(roomItems);
      rows.push({
        kind: 'room-header',
        id: `room-header:${room}`,
        room,
        count: roomItems.length,
        counts: roll.counts,
        est: roll.est,
        outstanding: roll.outstanding,
        collapsed,
      });

      if (collapsed) continue;

      const lastIndex = roomItems.length - 1;
      roomItems.forEach((item, index) => {
        const pos: RowPos = roomItems.length === 1 ? 'only' : index === 0 ? 'first' : index === lastIndex ? 'last' : 'middle';
        rows.push({ kind: 'item', id: item.id, item, room, localIndex: index, roomLength: roomItems.length, pos });
      });

      if (!selectMode) {
        rows.push({ kind: 'quick-add', id: `quick-add:${room}`, room });
      }
    }
    return rows;
  }, [allSetupItems.length, rooms, collapsedRooms, selectMode]);

  // A link to one item (?focus=<id>, the Assistant's rows): FlashList mounts only rows near
  // the screen, so the scroll goes by index once the row is in the list.
  const focusScrolled = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!focusId || focusScrolled.current === focusId) return;
    const index = flatData.findIndex((row) => row.kind === 'item' && row.item.id === focusId);
    if (index < 0) return;
    focusScrolled.current = focusId;
    const timer = setTimeout(() => listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.3 }), FOCUS_SCROLL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focusId, flatData]);

  const renderItem = React.useCallback<ListRenderItem<SetupRow>>(
    ({ item: row, index }) => {
      const prev = index > 0 ? flatData[index - 1] : undefined;
      const spacing = setupRowSpacing(prev, row);
      if (row.kind === 'room-header') {
        return (
          // A room's head, rows and add row move as one card in the page's arrive (HOUP-783).
          <ListSlice card={row.room} className={spacing}>
          <Pressable
            onPress={() => toggleRoomCollapsed(row.room)}
            accessibilityRole="button"
            accessibilityState={{ expanded: !row.collapsed }}
            className="min-h-11 flex-row items-center gap-1.5 px-1"
          >
            {row.collapsed ? <ChevronRight size={14} className="text-muted-foreground" /> : <ChevronDown size={14} className="text-muted-foreground" />}
            <Text className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              {row.room} <Text style={{ fontVariant: ['tabular-nums'] }}>({row.count})</Text>
            </Text>
            {/* H3: meters are local — capped, not edge-to-edge. */}
            <View className="mx-2 max-w-[180px] flex-1">
              <SegmentedBar counts={row.counts} />
            </View>
            <Text className="ml-auto text-xs tabular-nums text-muted-foreground">
              <Text className="font-medium text-foreground">{setupMoney(row.est)}</Text>
              {row.outstanding > 0 && <Text> · {row.outstanding} to buy</Text>}
            </Text>
          </Pressable>
          </ListSlice>
        );
      }
      if (row.kind === 'item') {
        const roomItems = rooms.get(row.room) ?? [];
        return (
          <ListSlice card={row.room} pos={row.pos} className={spacing}>
            <FocusTarget focused={row.item.id === focusId} afterMs={FOCUS_SCROLL_MS}>
              <SetupItemCard
                item={row.item}
                stores={stores}
                selectMode={selectMode}
                selected={selectedIds.has(row.item.id)}
                onToggleSelect={toggleSelect}
                onStatusChange={setStatus}
                onPatch={patchRow}
                onDelete={() => void askDelete(row.item)}
                onEdit={edit}
                onMoveUp={() => move(roomItems, row.localIndex, row.localIndex - 1)}
                onMoveDown={() => move(roomItems, row.localIndex, row.localIndex + 1)}
                canMoveUp={row.localIndex > 0}
                canMoveDown={row.localIndex < row.roomLength - 1}
                commentCount={commentSummaries[row.item.id]?.count ?? 0}
                latestComment={commentSummaries[row.item.id]?.latest}
                docLink={docOf(row.item.id)}
                onCommentsChanged={refreshComments}
                supabase={supabase}
              />
            </FocusTarget>
          </ListSlice>
        );
      }
      // quick-add
      return (
        <ListSlice card={row.room} className={spacing}>
          <QuickAddRow groupId={group?.id ?? ''} room={row.room} drafts={quickAddDrafts} onCreated={(item) => writeRow(item)} />
        </ListSlice>
      );
    },
    [
      flatData,
      focusId,
      rooms,
      stores,
      selectMode,
      selectedIds,
      toggleSelect,
      setStatus,
      patchRow,
      askDelete,
      move,
      edit,
      commentSummaries,
      docOf,
      refreshComments,
      supabase,
      toggleRoomCollapsed,
      group?.id,
      quickAddDrafts,
      writeRow,
    ]
  );

  if (cacheLoading || !pageReady(page.loaded, allSetupItems)) {
    return (
      <SkeletonPage />
    );
  }

  if (!group) {
    return <NoGroupScreen />;
  }

  const viewSwitch = page.careOn ? (
    <SegmentedControl
      options={SETUP_PAGE_VIEWS}
      value={view}
      onChange={setView}
      size="sm"
      accessibilityLabel="Home Setup view"
    />
  ) : null;

  if (page.careOn && view === 'care') {
    return (
      <ScreenBackground>
        <CommentLink kind="setup" items={allSetupItems} />
        <CareView
          header={viewSwitch}
          groupId={group.id}
          currentUserId={currentUserId}
          region={group.region}
          groupMembers={groupMembers}
          memberProfiles={memberProfiles}
          setupRooms={roomNames}
        />
      </ScreenBackground>
    );
  }

  const head = (
    <SetupHead
      above={viewSwitch}
      allItemsCount={allSetupItems.length}
      reorderMode={reorderMode}
      onExitReorderMode={exitReorder}
      selectMode={selectMode}
      onToggleSelectMode={toggleSelectMode}
      onRefresh={() => void page.refresh()}
      onAddItem={page.add}
      overall={overall}
      doneCount={page.doneCount}
    />
  );

  const listHeaderElement = (
    <SetupListHeader
      allItemsCount={allSetupItems.length}
      reorderMode={reorderMode}
      overall={overall}
      topRoomSummaries={page.topRooms}
      notice={notice}
      search={search}
      onSearchChange={setSearch}
      statusSegment={statusSegment}
      onStatusSegmentChange={setStatusSegment}
      mineOnly={mineOnly}
      onToggleMineOnly={toggleMineOnly}
      existingRooms={roomNames}
      roomFilter={roomFilter}
      onOpenRoomPicker={() => setRoomPickerOpen(true)}
      stores={stores}
      storeFilter={storeFilter}
      onOpenStorePicker={() => setStorePickerOpen(true)}
      storeTrip={storeTrip}
      isSeeding={starter.isSeeding}
      onSeedTemplates={starter.seed}
    />
  );

  const budgetFooterElement = <SetupBudgetFooter allItemsCount={allSetupItems.length} allSetupItems={allSetupItems} />;

  const emptyMatchElement =
    allSetupItems.length > 0 ? (
      <Card className="items-center rounded-3xl px-4 py-10">
        <Text className="text-center text-body text-muted-foreground">No items match the current filters.</Text>
      </Card>
    ) : null;

  return (
    <ScreenBackground>
      <CommentLink kind="setup" items={allSetupItems} />
      {reorderMode ? (
        <PageScroll head={head} contentContainerStyle={{ gap: 16, paddingBottom: insets.bottom + 96 }}>
          {listHeaderElement}

          {allSetupItems.length > 0 && (
            <View className="gap-4">
              {Array.from(rooms.entries()).map(([room, roomItems]) => {
                const collapsed = collapsedRooms.has(room);
                const roll = summarize(roomItems);
                return (
                  <View key={room} className="gap-2">
                    <Pressable
                      onPress={() => toggleRoomCollapsed(room)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: !collapsed }}
                      className="min-h-11 flex-row items-center gap-1.5 px-1"
                    >
                      {collapsed ? <ChevronRight size={14} className="text-muted-foreground" /> : <ChevronDown size={14} className="text-muted-foreground" />}
                      <Text className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                        {room} <Text style={{ fontVariant: ['tabular-nums'] }}>({roomItems.length})</Text>
                      </Text>
                      {/* H3: meters are local — capped, not edge-to-edge. */}
                      <View className="mx-2 max-w-[180px] flex-1">
                        <SegmentedBar counts={roll.counts} />
                      </View>
                      <Text className="ml-auto text-xs tabular-nums text-muted-foreground">
                        <Text className="font-medium text-foreground">{setupMoney(roll.est)}</Text>
                        {roll.outstanding > 0 && <Text> · {roll.outstanding} to buy</Text>}
                      </Text>
                    </Pressable>

                    {!collapsed && (
                      <ReorderableList
                        data={roomItems}
                        keyExtractor={(item) => item.id}
                        onReorder={page.reorder}
                        renderItem={(item, dragging) => (
                          <SetupItemCard
                            item={item}
                            stores={stores}
                            reorderMode
                            dragging={dragging}
                            onStatusChange={setStatus}
                            onPatch={patchRow}
                            onDelete={() => void askDelete(item)}
                            onEdit={edit}
                            commentCount={commentSummaries[item.id]?.count ?? 0}
                            latestComment={commentSummaries[item.id]?.latest}
                            docLink={docOf(item.id)}
                            supabase={supabase}
                          />
                        )}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {budgetFooterElement}
        </PageScroll>
      ) : (
        <PageList
          head={head}
          ref={listRef}
          data={flatData}
          keyExtractor={(row) => row.id}
          getItemType={(row) => row.kind}
          renderItem={renderItem}
          ListHeaderComponent={listHeaderElement}
          ListEmptyComponent={emptyMatchElement}
          ListFooterComponent={budgetFooterElement}
          keyboard
          contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        />
      )}

      {/* HOUP-174: Select-mode action bar — Reorder now lives here rather than
          as a persistent header peer (it needs no selection, unlike
          Actions/Delete, so it stays visible whether or not anything's
          checked). */}
      {selectMode && (
        <FloatingBar className="justify-between">
          <Text className="text-caption text-muted-foreground">
            {bulk.label}
          </Text>
          <View className="flex-row gap-2">
            {selectedIds.size === 0 && (
              <Button
                size="sm"
                variant="outline"
                onPress={startReorder}
              >
                <ArrowUpDown size={14} className="text-foreground" />
                <Text className="text-[0.8rem] font-medium text-foreground">Reorder</Text>
              </Button>
            )}
            {selectedIds.size > 0 && (
              <>
                <Button size="sm" variant="outline" onPress={() => setBulkSheetOpen(true)}>
                  Actions
                </Button>
                {/* E4: destructive is danger text, no fill. */}
                <Button size="sm" variant="outline" textClassName="text-destructive" onPress={() => void bulk.remove()}>
                  Delete
                </Button>
              </>
            )}
            <Button
              size="icon-sm"
              variant="outline"
              onPress={clearOrExitSelect}
              accessibilityLabel={selectedIds.size > 0 ? 'Clear selection' : 'Exit select mode'}
            >
              <X size={14} className="text-foreground" />
            </Button>
          </View>
        </FloatingBar>
      )}

      <SetupItemSheet
        key={sheet.key}
        open={sheet.open}
        onOpenChange={(open) => !open && sheet.close()}
        item={sheet.item}
        groupId={group.id}
        existingRooms={roomNames}
        stores={stores}
        onStoreCreated={addStore}
        onSave={writeRow}
        onDelete={softDeleteRow}
      />

      <BulkActionsSheet open={bulkSheetOpen} onOpenChange={setBulkSheetOpen} stores={stores} onSetStatus={(status) => bulkSet({ status })} onSetStore={(store_id) => bulkSet({ store_id })} />

      {/* HOUP-174: Room/Store filter pickers — replace the chip-wall filters
          with a single trigger chip each (H5: the control lives with the
          surface it filters). */}
      <BottomSheet open={roomPickerOpen} onOpenChange={setRoomPickerOpen} className="max-h-[70%] pb-2">
        <View className="gap-1.5 px-1.5 pt-1.5">
          <Text className="px-1.5 text-micro-label uppercase text-muted-foreground">Room</Text>
          <ListGroup>
            <ListItem
              onPress={() => {
                setRoomFilter(null);
                setRoomPickerOpen(false);
              }}
            >
              <ListItemContent>
                <ListItemTitle className={cn(!roomFilter && 'text-primary')}>All rooms</ListItemTitle>
              </ListItemContent>
              <ListItemTrailing>{!roomFilter && <Check size={16} className="text-primary" />}</ListItemTrailing>
            </ListItem>
            {roomNames.map((room) => (
              <ListItem
                key={room}
                onPress={() => {
                  setRoomFilter(room);
                  setRoomPickerOpen(false);
                }}
              >
                <ListItemContent>
                  <ListItemTitle className={cn(roomFilter === room && 'text-primary')}>{room}</ListItemTitle>
                </ListItemContent>
                <ListItemTrailing>{roomFilter === room && <Check size={16} className="text-primary" />}</ListItemTrailing>
              </ListItem>
            ))}
          </ListGroup>
        </View>
      </BottomSheet>

      <BottomSheet open={storePickerOpen} onOpenChange={setStorePickerOpen} className="max-h-[70%] pb-2">
        <View className="gap-1.5 px-1.5 pt-1.5">
          <Text className="px-1.5 text-micro-label uppercase text-muted-foreground">Store</Text>
          <ListGroup>
            <ListItem
              onPress={() => {
                setStoreFilter(null);
                setStorePickerOpen(false);
              }}
            >
              <ListItemContent>
                <ListItemTitle className={cn(!storeFilter && 'text-primary')}>All stores</ListItemTitle>
              </ListItemContent>
              <ListItemTrailing>{!storeFilter && <Check size={16} className="text-primary" />}</ListItemTrailing>
            </ListItem>
            {stores.map((s) => (
              <ListItem
                key={s.id}
                onPress={() => {
                  setStoreFilter(s.id);
                  setStorePickerOpen(false);
                }}
              >
                <ListItemContent>
                  <ListItemTitle className={cn(storeFilter === s.id && 'text-primary')}>{s.name}</ListItemTitle>
                </ListItemContent>
                <ListItemTrailing>{storeFilter === s.id && <Check size={16} className="text-primary" />}</ListItemTrailing>
              </ListItem>
            ))}
          </ListGroup>
        </View>
      </BottomSheet>
    </ScreenBackground>
  );
}
