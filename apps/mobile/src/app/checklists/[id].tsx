// HOUP-79: native Checklists — checklist detail (the cross-section nexus).
// Faithful-but-focused port of apps/web/src/app/checklists/[id]/page.tsx: item
// add/check/uncheck/reorder/delete, the scheduled-date ↔ linked dashboard to-do
// sync, Shopping cost logging, Repeating cadence/renewal + explicit renew
// banner, and manual "Start again". Reuses useChecklistToggle from
// @homeup/core (promoted this ticket) so check/uncheck side effects never fork
// from the web detail page or the /tasks inline panel.
//
// Deferred vs. the web page (named, not dropped): the "✓ checked by <name>"
// attribution shows the checked date only, no member name — apps/mobile's
// useDataCache() has no memberProfiles field yet (same gap HOUP-81 already
// flagged and deferred for assignee display). Wire this once a screen
// promotes memberProfiles into the native DataCacheProvider.
import * as React from 'react';
import { Pressable, View } from 'react-native';
// HOUP-318: keyboard-aware scroll container (same swap as Home/Costs) so an
// inline field low on the page scrolls above the on-screen keyboard.
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ArrowLeft, CalendarDays, RotateCcw, ChevronRight, GripVertical, MoreHorizontal } from '@homeup/ui/src/icons';
import {
  Text,
  BottomSheet,
  Button,
  Card,
  ChecklistAddWell,
  ChecklistItemList,
  DatePicker,
  Input,
  LeadingTile,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ProgressBar,
  ReorderableList,
  LoadingPage, ScreenBackground,
  SegmentedControl,
  SheetBackRow,
  SheetMenuItem,
  SheetMenuValue,
  Switch,
  cn,
  haptics,
} from '@homeup/ui';
import { availableSortModes, CHECKLIST_SORT_LABELS, RENEWAL_MODES, useChecklistPage } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useModuleSettingsSheet } from '@/features/settings/module-settings-sheet';
import { NoGroupScreen } from '@/components/no-group-screen';
import { useOpenRoute } from '@/lib/tab-routes';
import { checklistTypeIcon } from '@/features/checklists/checklist-ui';

// HOUP-174 (E2): micro-label group headers, same class combo as
// apps/mobile/src/app/settings/index.tsx's GroupLabel — not exported from
// there (that file is app-local), so this screen's own copy.
function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <Text className="cap-inscription px-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
      {children}
    </Text>
  );
}

// HOUP-327: header overflow menu rows come from the shared sheet menu parts
// (SheetMenuItem, SheetMenuValue, SheetBackRow in packages/ui sheet-row.tsx).
type MenuView = 'menu' | 'sort' | 'rename';

export default function ChecklistDetailScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const openRoute = useOpenRoute();
  const { id: checklistId } = useLocalSearchParams<{ id: string }>();
  const { group, currentUserId, userSettings, loading: cacheLoading } = useDataCache();
  const page = useChecklistPage({
    checklistId,
    groupId: group?.id,
    currentUserId,
    userSettings,
    openList: (id, { replace }) => (replace ? router.replace : router.push)(`/checklists/${id}` as Href),
    leave: () => {
      setShowMenuSheet(false);
      router.back();
    },
  });
  const { checklist, orderedItems, viewPrefs, progress, spend, items, date, repeat, renewal } = page;

  // HOUP-304: "Remove date" demoted from an inline full-width row action into
  // this sheet's own action (Decision 2 default, Hearth M4).
  const [showDateSheet, setShowDateSheet] = React.useState(false);
  // HOUP-200: drag-to-reorder toggle, mirrors HOUP-129 Setup / HOUP-175
  // Groceries' reorderMode convention (mutually exclusive with the row's own
  // tap-to-check/delete controls per ReorderableList's safety contract).
  const [reorderMode, setReorderMode] = React.useState(false);
  // HOUP-327: header overflow menu (replaces the resting Trash2) + its Sort
  // sub-panel (E3 — back row, selection as accent text + check).
  const [showMenuSheet, setShowMenuSheet] = React.useState(false);
  const settings = useModuleSettingsSheet('checklists');
  const [menuView, setMenuView] = React.useState<MenuView>('menu');
  // HOUP-328: List rename sub-panel draft — set when entering the panel.
  const [renameDraft, setRenameDraft] = React.useState('');

  /** A menu row that acts on the items, then closes the menu. */
  const thenClose = (act: () => void) => () => {
    act();
    setShowMenuSheet(false);
  };
  const commitRename = () => {
    page.rename(renameDraft);
    setShowMenuSheet(false);
    setMenuView('menu');
  };

  if (cacheLoading || !page.ready) {
    return <LoadingPage />;
  }

  if (!group) {
    return <NoGroupScreen />;
  }

  if (!checklist) {
    return (
      <ScreenBackground className="items-center justify-center gap-3 p-6">
        <Text className="text-body text-muted-foreground">Checklist not found.</Text>
        <Button variant="outline" size="sm" onPress={() => openRoute('/checklists')}>
          Back to all checklists
        </Button>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerClassName="gap-4 p-4"
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 96 }}
      >
        {/* Header */}
        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="-ml-2 h-11 w-11 items-center justify-center rounded-lg"
          >
            <ArrowLeft size={20} className="text-muted-foreground" />
          </Pressable>
          {/* v2 (E1): the header wears the same tile the row does. */}
          <LeadingTile sectionId="checklists" Icon={checklistTypeIcon(checklist.type)} size="md" />
          <Text numberOfLines={2} className="min-w-0 flex-1 font-heading text-display font-bold text-foreground">
            {checklist.title}
          </Text>
          {/* D3: the resting Trash2 moves into the menu's Danger group below. */}
          <Pressable
            onPress={() => {
              setMenuView('menu');
              setShowMenuSheet(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="More"
            className="h-11 w-11 items-center justify-center rounded-lg border border-border bg-muted"
          >
            <MoreHorizontal size={16} className="text-muted-foreground" />
          </Pressable>
        </View>

        {/* Repeating: due-to-renew card, explicit action, never passive. H2: a
            neutral card with the section tile; its button is the one primary. */}
        {renewal && (
          <Card className="rounded-3xl">
            <View className="flex-row flex-wrap items-center gap-3 px-4">
              <LeadingTile sectionId="checklists" Icon={RotateCcw} size="md" />
              <View className="min-w-0 flex-1">
                <Text className="text-body font-semibold text-foreground">Due to renew</Text>
                <Text className="text-caption text-muted-foreground">
                  {renewal.text}
                </Text>
              </View>
              <Button size="sm" onPress={renewal.run}>
                {renewal.button}
              </Button>
            </View>
          </Card>
        )}

        {/* Settings card: one v2 card, hairline dividers between its rows (H4). */}
        <Card className="rounded-3xl">
          <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4">
            <Text className={cn('text-caption', page.state.done ? 'font-medium text-success' : 'text-muted-foreground')}>{page.state.label}</Text>
            <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {progress.done} of {progress.total} done
              {spend && (
                <>
                  {' · '}
                  <Text className="text-foreground">{spend.spent}</Text>
                  {` of ${spend.total}`}
                </>
              )}
            </Text>
          </View>
          {progress.total > 0 && <ProgressBar value={progress.done} total={progress.total} className="mx-4 h-[3px] w-auto" />}

          {/* Date property row (E2): shows its value, tap opens the date
              sheet (picker + Remove, Hearth M4). Same row on web. */}
          <Pressable
            onPress={() => setShowDateSheet(true)}
            accessibilityRole="button"
            accessibilityLabel={date.label}
            className="min-h-11 flex-row items-center gap-3 border-t border-border/60 px-4 pt-3"
          >
            <CalendarDays size={16} className="text-muted-foreground" />
            <Text className="flex-1 text-body text-foreground">{date.label}</Text>
            <Text className={cn('text-caption', date.className)}>{date.text}</Text>
            <ChevronRight size={14} className="text-muted-foreground" />
          </Pressable>

          {/* Shopping: cost-logging toggle */}
          {page.logsCosts && (
            <View className="min-h-11 flex-row items-center gap-3 border-t border-border/60 px-4 pt-3">
              <Text className="flex-1 text-body text-foreground">Log checked items in Costs</Text>
              <Switch checked={checklist.log_costs} onChange={page.setLogCosts} label="Log checked items in Costs" />
            </View>
          )}

          {/* Repeating: cadence + renewal mode */}
          {checklist.type === 'repeating' && (
            <View className="gap-2 border-t border-border/60 px-4 pt-3">
              <View className="flex-row items-center gap-2">
                <RotateCcw size={14} className="text-muted-foreground" />
                <Text className="text-sm text-foreground">Repeats every</Text>
                <Input
                  keyboardType="number-pad"
                  value={String(repeat.days)}
                  onChangeText={repeat.setDays}
                  className="w-14 text-center"
                />
                <Text className="text-sm text-foreground">days</Text>
              </View>
              <SegmentedControl
                options={RENEWAL_MODES.map((m) => ({ value: m, label: m === 'clone' ? 'Clone a fresh copy' : 'Reset in place' }))}
                value={repeat.mode}
                onChange={repeat.setMode}
                accessibilityLabel="Renewal"
              />
              <Text className="text-xs text-muted-foreground">{repeat.hint}</Text>
            </View>
          )}
        </Card>

        <BottomSheet open={showDateSheet} onOpenChange={setShowDateSheet}>
          <View className="gap-3 px-4 pb-4">
            <Text className="text-sm font-medium text-foreground">{date.label}</Text>
            <DatePicker
              value={date.value}
              onChange={date.set}
              emptyLabel="No date"
            />
            {/* E4: destructive sits alone, danger text, no fill. */}
            {!!date.value && (
              <Pressable
                onPress={() => {
                  date.set(null);
                  setShowDateSheet(false);
                }}
                accessibilityRole="button"
                className="min-h-11 items-center justify-center border-t border-border/60"
              >
                <Text className="text-body font-medium text-destructive">Remove date</Text>
              </Pressable>
            )}
          </View>
        </BottomSheet>

        {settings.sheet}

        {/* HOUP-327: header overflow menu (D3 — Delete list is the lone
            danger row here, replacing the resting Trash2 above). */}
        <BottomSheet open={showMenuSheet} onOpenChange={setShowMenuSheet}>
          <View className="gap-0.5 px-1 pb-1">
            {menuView === 'menu' && (
              <>
                <GroupLabel>List</GroupLabel>
                <SheetMenuItem
                  label="Sort"
                  trailing={<SheetMenuValue>{CHECKLIST_SORT_LABELS[viewPrefs.sortMode]}</SheetMenuValue>}
                  onPress={() => setMenuView('sort')}
                />
                <View className="flex-row items-center justify-between gap-2 px-3 py-2.5">
                  <Text className="text-body text-foreground">Completed to bottom</Text>
                  <Switch checked={viewPrefs.completedToBottom} onChange={viewPrefs.setCompletedToBottom} />
                </View>
                <SheetMenuItem
                  label="Rename"
                  trailing={<SheetMenuValue>{checklist.title}</SheetMenuValue>}
                  onPress={() => {
                    setRenameDraft(checklist.title);
                    setMenuView('rename');
                  }}
                />

                <View className="my-1 h-px bg-border" />

                <GroupLabel>Items</GroupLabel>
                {page.openCount > 0 && <SheetMenuItem label="Check all" onPress={thenClose(page.checkAll)} />}
                {page.doneCount > 0 && <SheetMenuItem label="Uncheck all" onPress={thenClose(page.uncheckAll)} />}
                <SheetMenuItem
                  label={`Clear completed · ${page.doneCount}`}
                  onPress={thenClose(page.clearCompleted)}
                  disabled={page.doneCount === 0}
                />

                {settings.available ? (
                  <>
                    <View className="my-1 h-px bg-border" />
                    {/* The defaults for every list; Sort and Completed to bottom above are this list's. */}
                    <SheetMenuItem
                      label={settings.label}
                      onPress={() => {
                        setShowMenuSheet(false);
                        settings.open();
                      }}
                    />
                  </>
                ) : null}

                <View className="my-1 h-px bg-border" />

                <GroupLabel>Danger</GroupLabel>
                <SheetMenuItem label="Delete list" danger onPress={() => void page.remove()} />
              </>
            )}

            {menuView === 'sort' && (
              <>
                <SheetBackRow label="Sort" onPress={() => setMenuView('menu')} />
                {availableSortModes(checklist.type).map((mode) => (
                  <SheetMenuItem
                    key={mode}
                    label={CHECKLIST_SORT_LABELS[mode]}
                    active={viewPrefs.sortMode === mode}
                    onPress={() => {
                      haptics.select();
                      viewPrefs.setSortMode(mode);
                      setReorderMode(false);
                      setMenuView('menu');
                    }}
                  />
                ))}
              </>
            )}

            {menuView === 'rename' && (
              <>
                <SheetBackRow label="Rename" onPress={() => setMenuView('menu')} />
                <View className="gap-2 px-3 py-2">
                  <Input
                    value={renameDraft}
                    onChangeText={setRenameDraft}
                    autoFocus
                    selectTextOnFocus
                    onSubmitEditing={commitRename}
                    returnKeyType="done"
                  />
                </View>
              </>
            )}
          </View>
        </BottomSheet>

        {/* Items — HOUP-332: shared ChecklistItemList primitive (also used by
            the /tasks + home-hero inline panel) owns resting rows + the add
            well; reorder mode stays a detail-only affordance rendered here. */}
        {orderedItems.length > 1 && viewPrefs.sortMode === 'manual' && (
          <View className="flex-row items-center justify-end px-1">
            <Button size="sm" variant={reorderMode ? 'default' : 'outline'} onPress={() => setReorderMode((v) => !v)}>
              {reorderMode ? 'Done' : 'Reorder'}
            </Button>
          </View>
        )}
        {reorderMode && viewPrefs.sortMode === 'manual' && orderedItems.length > 1 ? (
          // D7: reorder always drags the flat, order-ascending array — never
          // the sorted/partitioned display — so a drop reindexes real manual
          // order faithfully regardless of the active sort/band. Gate mirrors
          // the Reorder button's own condition above so a sort change (or a
          // concurrent delete dropping the count to 1) can never strand this
          // branch on screen with no way back to the normal list.
          <>
            <ReorderableList
              data={orderedItems}
              keyExtractor={(item) => item.id}
              onReorder={items.reorder}
              renderItem={(item, dragging) => (
                <ListItem className={dragging ? 'bg-accent/30' : undefined}>
                  <ListItemLeading>
                    <GripVertical size={16} className="text-muted-foreground" />
                  </ListItemLeading>
                  <ListItemContent>
                    <Text className={`text-sm ${item.is_done ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                      {item.label}
                    </Text>
                  </ListItemContent>
                </ListItem>
              )}
            />
            {/* Review fix (HOUP-332): the add well used to be an unconditional
                sibling here; moving it inside ChecklistItemList hid it whenever
                reorder mode swapped that primitive out for ReorderableList. */}
            <ChecklistAddWell checklist={checklist} orderedItems={orderedItems} onAdd={items.add} />
          </>
        ) : (
          <ChecklistItemList
            checklist={checklist}
            orderedItems={orderedItems}
            viewPrefs={viewPrefs}
            variant="detail"
            onToggle={items.toggle}
            onAdd={items.add}
            onRename={items.rename}
            onReprice={items.reprice}
            onDelete={items.remove}
          />
        )}

        {/* Start again (when complete or archived) */}
        {page.canStartAgain && (
          <Button variant="outline" onPress={page.startAgain} className="h-11">
            <RotateCcw size={14} className="text-foreground" />
            <Text className="text-sm font-medium text-foreground">Start again</Text>
          </Button>
        )}
      </KeyboardAwareScrollView>
    </ScreenBackground>
  );
}
