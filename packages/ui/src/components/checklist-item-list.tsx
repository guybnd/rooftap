// HOUP-332: the ONE native item-list primitive — resting item rows (checkbox,
// tap-to-rename/re-price, swipe-right toggle / swipe-left delete), the fast
// add well (HOUP-329: multi-line paste, duplicate nudge, keep-focus-after-add),
// and the Completed band fold (HOUP-327). Used by BOTH the checklist detail
// screen (`variant="detail"`) and the /tasks + home-hero inline panel
// (`variant="inline"`) so resting item-row markup exists in exactly one place.
//
// Deliberately NOT here (stays screen-owned, detail-only): the sort-mode menu,
// bulk actions (Check/Uncheck all, Clear completed), reorder mode (native's
// drag-to-reorder ReorderableList), list settings, delete-list. `variant`
// otherwise only changes density/inset styling and whether the trailing
// `done / total` + "Open full checklist" line renders (inline only — detail
// already shows that in its own header card above this list).
import * as React from 'react';
import { Pressable, View, type TextInput } from 'react-native';
import { Check, ChevronDown, ChevronRight, Plus, RotateCcw, Trash2 } from '../icons';
import {
  completion,
  findDuplicateLabel,
  splitPastedIntoField,
  centsToDollars,
  dollarsToCents,
  sortItems,
  partitionDone,
  type Checklist,
  type ChecklistTaskItem,
  formatPastDay,
  currencySymbol,
  useScratchHold,
  type ChecklistItemListViewPrefs,
  useAddedRows,
} from '@homeup/core';
import { cn } from '../lib/cn';
import { commit, tick } from '../lib/haptics';
import { layoutSlide } from '../lib/layout-slide';
import { Text } from './text';
import { Button } from './button';
import { Input } from './input';
import { EditableText } from './editable-text';
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle } from './list-item';
import { SwipeActions, type SwipeConfig } from './swipe-actions';
import { ScratchOff } from './scratch-off';
import { DoneStamp } from './done-stamp';
import { FadeIn } from 'react-native-reanimated';
import { EnterView } from './enter-view';
import { PopPressable } from '../primitives/pop-press';
import { popSticker, usePopInk, usePopPage, useSearchPill } from '../theme/sketch';
import { stickerStyle } from '../lib/sticker-style';
import { useThemeMaterial } from '../theme/theme-provider';

// Pop: the add row sits on the card itself; the field is its own pill.
const POP_ADD_ROW = { backgroundColor: 'transparent', paddingHorizontal: 0 } as const;

// Pop (Guy, Dec 5): a box is a sticker in the page's button colour; ticked
// fills lime with an ink check. Done rows stay readable (no fade).
const POP_CHECK_BOX = { width: 26, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center' } as const;
// The inline list (Now card, task rows) gets one ink frame so it reads as a list, not loose text.
const POP_INLINE_FRAME = { borderWidth: 2, borderRadius: 16, overflow: 'hidden' } as const;

/** Pop's checkbox style, or undefined off Pop. */
function usePopCheckbox(): ((done: boolean) => object) | undefined {
  const pop = useThemeMaterial().pop;
  const page = usePopPage();
  return React.useMemo(() => {
    if (!pop) return undefined;
    const open = page.tints.buttonFill;
    return (done: boolean) => {
      // A little sticker: outlined box with a hard drop; ticked, it is
      // pressed in (no drop, moved onto it) and lime.
      const sticker = popSticker(done ? page.look.ticked : open, page.look);
      return {
        ...sticker,
        ...POP_CHECK_BOX,
        borderWidth: 2.5,
        boxShadow: stickerStyle({ drop: done ? 'none' : 's' }, page.look).boxShadow,
        transform: done ? [{ translateX: 2 }, { translateY: 3 }] : [],
      };
    };
  }, [pop, page]);
}

/** How an item goes to its new place in the list. */
const ITEM_SLIDE = layoutSlide(260);
const DONE_CFG: SwipeConfig = { bg: 'bg-success/15', activeBg: 'bg-success', icon: <Check size={18} className="text-success-foreground" />, label: 'Done' };
const UNCHECK_CFG: SwipeConfig = { bg: 'bg-muted-foreground/15', activeBg: 'bg-muted-foreground', icon: <RotateCcw size={18} className="text-background" />, label: 'Uncheck' };
const DELETE_CFG: SwipeConfig = { bg: 'bg-destructive/15', activeBg: 'bg-destructive', icon: <Trash2 size={18} className="text-white" />, label: 'Delete' };

export interface ChecklistItemListProps {
  checklist: Checklist;
  /** The flat, order-ascending, unpartitioned array (D7) — never a sorted view. */
  orderedItems: ChecklistTaskItem[];
  viewPrefs: ChecklistItemListViewPrefs;
  variant: 'detail' | 'inline';
  onToggle: (item: ChecklistTaskItem) => void;
  onAdd: (labels: string[], opts?: { costCents?: number | null }) => ChecklistTaskItem[];
  onRename: (item: ChecklistTaskItem, label: string) => void;
  onReprice: (item: ChecklistTaskItem, dollars: string) => void;
  onDelete: (item: ChecklistTaskItem) => void;
  /** Open the full checklist detail screen — inline variant only. */
  onOpenFull?: () => void;
  /** Focus the add well's label input once, on mount (quick-menu create flow). */
  autoFocusAdd?: boolean;
}

export interface ChecklistAddWellProps {
  checklist: Checklist;
  onAdd: (labels: string[], opts?: { costCents?: number | null }) => ChecklistTaskItem[];
  /** Focus the add well's label input once, on mount (quick-menu create flow). */
  autoFocusAdd?: boolean;
  /** The flat, order-ascending, unpartitioned array (D7) — used for duplicate-label detection only. */
  orderedItems: ChecklistTaskItem[];
}

/**
 * The add well, split out of `ChecklistItemList` so a screen can render it
 * standalone alongside a substitute row list (HOUP-332: the native detail
 * screen's drag-to-reorder `ReorderableList` swaps out `ChecklistItemList`
 * entirely, and without this the add well disappeared with it).
 */
export function ChecklistAddWell({ checklist, onAdd, autoFocusAdd, orderedItems }: ChecklistAddWellProps) {
  const [newLabel, setNewLabel] = React.useState('');
  const [newCost, setNewCost] = React.useState('');
  const labelInputRef = React.useRef<TextInput>(null);
  const duplicate = React.useMemo(() => findDuplicateLabel(orderedItems, newLabel), [orderedItems, newLabel]);

  React.useEffect(() => {
    if (autoFocusAdd) labelInputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commitLabels = (labels: string[]) => {
    const costCents = checklist.type === 'shopping' && newCost.trim() ? Math.round(parseFloat(newCost) * 100) : null;
    const rows = onAdd(labels, { costCents: Number.isFinite(costCents as number) ? costCents : null });
    if (rows.length === 0) return;
    commit();
    setNewLabel('');
    if (rows.length === 1) setNewCost('');
    labelInputRef.current?.focus();
  };

  const addItem = (opts?: { force?: boolean }) => {
    if (!newLabel.trim()) return;
    if (duplicate && !opts?.force) return;
    commitLabels([newLabel]);
  };

  const addPill = useSearchPill();
  const addInk = usePopInk();
  const addPop = useThemeMaterial().pop;
  const addPage = usePopPage();
  const onLabelChange = (value: string) => {
    if (/[\r\n]/.test(value)) {
      const labels = splitPastedIntoField({ current: '', pasted: value });
      if (labels.length > 0) commitLabels(labels);
      return;
    }
    setNewLabel(value);
  };

  return (
    <View className="gap-1.5">
      <View className="flex-row items-center gap-2 rounded-lg bg-muted/30 px-3 py-2" style={addPill ? POP_ADD_ROW : undefined}>
        <View className="min-w-0 flex-1 justify-center" style={addPill}>
        <Input
          ref={labelInputRef}
          value={newLabel}
          onChangeText={onLabelChange}
          placeholder="Add an item…"
          onSubmitEditing={() => addItem()}
          returnKeyType="done"
          multiline
          submitBehavior="submit"
          textAlignVertical="center"
          className="min-w-0 flex-1 border-0 bg-transparent px-0"
        />
        </View>
        {checklist.type === 'shopping' && (
          <Input
            value={newCost}
            onChangeText={setNewCost}
            placeholder={currencySymbol()}
            keyboardType="decimal-pad"
            onSubmitEditing={() => addItem()}
            submitBehavior="submit"
            className="w-16"
          />
        )}
        {addPop ? (
          <PopPressable
            onPress={() => addItem()}
            disabled={!newLabel.trim() || !!duplicate}
            accessibilityRole="button"
            accessibilityLabel="Add item"
            hitSlop={6}
            style={[
              popSticker(addPage.tints.buttonFill, addPage.look),
              { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', opacity: !newLabel.trim() || duplicate ? 0.6 : 1 },
            ]}
          >
            <Plus size={18} strokeWidth={3} color={addInk} />
          </PopPressable>
        ) : (
          <Button size="sm" onPress={() => addItem()} disabled={!newLabel.trim() || !!duplicate}>
            <Plus size={14} className="text-primary-foreground" />
          </Button>
        )}
      </View>
      {duplicate && (
        <View className="flex-row flex-wrap items-center gap-1 px-3" accessibilityLiveRegion="polite">
          <Text className="text-caption text-warning">{duplicate.label} is already on this list ·</Text>
          <Pressable onPress={() => addItem({ force: true })} hitSlop={8} accessibilityRole="button">
            <Text className="text-caption text-ring">Add anyway</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export function ChecklistItemList({
  checklist,
  orderedItems,
  viewPrefs,
  variant,
  onToggle,
  onAdd,
  onRename,
  onReprice,
  onDelete,
  onOpenFull,
  autoFocusAdd,
}: ChecklistItemListProps) {
  const sortedItems = React.useMemo(() => sortItems(orderedItems, viewPrefs.sortMode), [orderedItems, viewPrefs.sortMode]);
  // A ticked item is scratched off in its spot, then moves to Completed (core use-scratch-hold.ts).
  const scratch = useScratchHold();
  const { open: openItems, done: doneItems } = React.useMemo(() => partitionDone(sortedItems, scratch.held), [sortedItems, scratch.held]);
  const toggle = (item: ChecklistTaskItem) => {
    scratch.willToggle(item);
    onToggle(item);
  };
  const { done, total } = React.useMemo(() => completion(orderedItems), [orderedItems]);
  // Items added here show at once, also past a long list's "Show more" cut.
  const [added, noteAdded] = useAddedRows();
  const add: ChecklistItemListProps['onAdd'] = (labels, opts) => {
    const rows = onAdd(labels, opts);
    noteAdded(...rows.map((row) => row.id));
    return rows;
  };

  const popBox = usePopCheckbox();
  const popInk = usePopInk();
  const renderItemRow = (item: ChecklistTaskItem) => (
    <EnterView key={item.id} layout={ITEM_SLIDE} entering={scratch.fresh.has(item.id) ? FadeIn.duration(220) : undefined}>
    <SwipeActions
      key={item.id}
      onSwipeRight={() => toggle(item)}
      onSwipeLeft={() => onDelete(item)}
      right={item.is_done ? UNCHECK_CFG : DONE_CFG}
      left={DELETE_CFG}
      className="rounded-none"
    >
      <ListItem className={cn('min-h-[44px] px-3 py-2', popBox && 'items-center', item.is_done && !popBox && 'opacity-[0.55]')}>
        <ListItemLeading className={popBox ? 'mt-0' : undefined}>
          <Pressable
            onPress={() => toggle(item)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.is_done }}
            accessibilityLabel={item.is_done ? 'Uncheck' : 'Check'}
            hitSlop={12}
            className={popBox ? undefined : cn('h-5 w-5 items-center justify-center rounded border', item.is_done ? 'border-success bg-success' : 'border-border')}
            style={popBox?.(item.is_done)}
          >
            {item.is_done && (popBox ? <Check size={15} strokeWidth={3.5} color={popInk} /> : <Check size={12} className="text-success-foreground" />)}
          </Pressable>
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle>
            <EditableText
              value={item.label}
              onCommit={(v) => onRename(item, v.trim())}
              hasChanged={(next, prev) => next.trim() !== prev}
              triggerClassName="min-w-0 shrink"
            >
              <ScratchOff done={item.is_done} animate={scratch.fresh.has(item.id)}>
                <Text numberOfLines={1} className={cn('text-sm', item.is_done && !popBox ? 'text-muted-foreground' : 'text-foreground')}>
                  {item.label}
                </Text>
              </ScratchOff>
            </EditableText>
            {checklist.type === 'shopping' && (
              <EditableText
                value={centsToDollars(item.cost_cents)}
                onCommit={(v) => onReprice(item, v)}
                hasChanged={(next, prev) => dollarsToCents(next) !== dollarsToCents(prev)}
                keyboardType="decimal-pad"
                placeholder={currencySymbol()}
                triggerClassName="shrink-0"
              >
                <Text className="text-xs text-muted-foreground">
                  {(item.cost_cents ?? 0) > 0 ? `${currencySymbol()}${centsToDollars(item.cost_cents)}` : '+ price'}
                </Text>
              </EditableText>
            )}
          </ListItemTitle>
          {item.is_done && item.checked_at && (
            <ListItemMeta>
              <Text className="text-[11px] text-muted-foreground">Checked {formatPastDay(new Date(item.checked_at))}</Text>
            </ListItemMeta>
          )}
        </ListItemContent>
        {item.is_done && scratch.held.has(item.id) ? <DoneStamp /> : null}
      </ListItem>
    </SwipeActions>
    </EnterView>
  );

  // The add well sits right after the open items, above the Completed band,
  // so new items land where you typed however long the done list grows.
  const addWell = (
    <ChecklistAddWell checklist={checklist} orderedItems={orderedItems} onAdd={add} autoFocusAdd={autoFocusAdd} />
  );
  const bandDone = viewPrefs.completedToBottom && doneItems.length > 0;
  const inlineFrame = popBox && variant === 'inline' ? { ...POP_INLINE_FRAME, borderColor: popInk } : undefined;

  return (
    <View className={cn('gap-2', variant === 'inline' && 'gap-1.5')}>
      {orderedItems.length > 0 && (
        <View className="gap-2">
          {viewPrefs.completedToBottom ? (
            <>
              {openItems.length > 0 && (
                <ListGroup bordered={variant === 'detail'} style={inlineFrame} keep={added}>{openItems.map(renderItemRow)}</ListGroup>
              )}
              {bandDone && addWell}
              {bandDone && (
                <View className="gap-2">
                  <Pressable
                    onPress={() => {
                      tick();
                      viewPrefs.setCollapsed(!viewPrefs.collapsed);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: !viewPrefs.collapsed }}
                    className="flex-row items-center gap-1.5 px-1 py-1"
                  >
                    {viewPrefs.collapsed ? (
                      <ChevronRight size={14} className="text-muted-foreground" />
                    ) : (
                      <ChevronDown size={14} className="text-muted-foreground" />
                    )}
                    <Text className="cap-inscription text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
                      Completed
                    </Text>
                    <Text className="text-[11px] text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                      {doneItems.length}
                    </Text>
                  </Pressable>
                  {!viewPrefs.collapsed && (
                    <ListGroup bordered={variant === 'detail'} style={inlineFrame}>{doneItems.map(renderItemRow)}</ListGroup>
                  )}
                </View>
              )}
            </>
          ) : (
            <ListGroup bordered={variant === 'detail'} style={inlineFrame} keep={added}>{sortedItems.map(renderItemRow)}</ListGroup>
          )}
        </View>
      )}

      {!bandDone && addWell}

      {variant === 'inline' && (
        <View className="flex-row items-center justify-between pt-1">
          <Text className="font-mono text-[11px] text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {done} / {total} done
          </Text>
          {onOpenFull && (
            <Pressable onPress={onOpenFull} hitSlop={8} accessibilityRole="button">
              <Text className="text-caption font-medium text-primary">Open full checklist ›</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
