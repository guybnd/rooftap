// What a reply changed, under the reply (Guy, Nov 7): each changed item as
// its module's REAL row, read live from the household's stores, so a task
// Rooftap added can be ticked, snoozed, reassigned or held for its menu right
// here, the same as on its own screen (useLiveRowRenderer, shared with the
// capture sheet's search results). A caption names what happened ("Added to
// Tasks") with Undo for things just added. Past CHANGES_SHOWN items the rest
// fold under "Show all". A change with no row of its own (a meal plan night,
// a calendar event) shows its summary line and opens its module.
// Web twin: apps/web/src/app/assistant/chat-changes.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Check, ChevronRight, EyeOff, PackageCheck, Plus, Undo2 } from '@homeup/ui/src/icons';
import { LeadingTile, ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTrailing, SpectrumOnce, SwipeActions, Text, cn, haptics, toast } from '@homeup/ui';
import {
  WithLiveStores,
  changeHref,
  focusLink,
  replyGroups,
  suggestGroups,
  undoAddedOf,
  useChangeCard,
  useSuggestedGroceries,
  type AssistantChange,
  type AssistantShown,
  type ChangeGroup,
  type ChangeGroupAction,
  type FocusKind,
  type LiveRowRef,
  type LiveStores,
  type SuggestGroup,
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useOpenRoute } from '@/lib/tab-routes';
import { sectionIconFor } from '@/lib/section-icons';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { useLiveRowRenderer } from '@/components/capture/capture-search-results';

/**
 * `action`: a titled group's header link. `rowExtra`: what one row adds to
 * its module's own row (the brief's "Not now"). Both only for the brief.
 */
export interface ChatChangesExtras {
  action?: (group: ChangeGroup) => ChangeGroupAction | null;
  rowExtra?: (group: ChangeGroup, id: string) => Partial<LiveRowRef>;
}

export function ChatChanges({
  changes,
  shown,
  fresh = false,
  extras,
}: {
  changes: AssistantChange[] | undefined;
  shown?: AssistantShown[];
  fresh?: boolean;
  extras?: ChatChangesExtras;
}) {
  // What the reply shows (show_items) first: it is the answer; then what it changed.
  const groups = React.useMemo(() => replyGroups(changes, shown), [changes, shown]);
  // Things it offers to add (suggest_items) come last: they are the next step.
  const offers = React.useMemo(() => suggestGroups(shown), [shown]);
  if (!groups.length && !offers.length) return null;
  return (
    <FreshContext.Provider value={fresh}>
      <View className="mt-2.5 gap-2.5">
        {groups.some((g) => g.rowKind) ? <LiveChanges groups={groups} extras={extras} /> : groups.map((g) => <ChangeCard key={g.key} group={g} renderRow={null} action={extras?.action?.(g) ?? null} />)}
        {offers.map((g) => (
          <SuggestCard key={g.key} group={g} />
        ))}
      </View>
    </FreshContext.Provider>
  );
}

const FreshContext = React.createContext(false);

/** Opens the stores the rows read only when a reply changed something that has a row. */
function LiveChanges({ groups, extras }: { groups: ChangeGroup[]; extras?: ChatChangesExtras }) {
  const { group, currentUserId } = useDataCache();
  return (
    <WithLiveStores groups={groups} groupId={group?.id} currentUserId={currentUserId} getClient={getCurrentSupabaseClient}>
      {(stores) => <LiveChangesBody groups={groups} extras={extras} stores={stores} />}
    </WithLiveStores>
  );
}

function LiveChangesBody({ groups, extras, stores }: { groups: ChangeGroup[]; extras?: ChatChangesExtras; stores: LiveStores }) {
  const { currentUserId, groupMembers, memberProfiles } = useDataCache();
  const openRoute = useOpenRoute();

  // An item's full editor lives on its own screen; the row's quick edits work here.
  // A tap opens the item in its own list, scrolled to it (focusLink).
  const openItem = (kind: FocusKind) => (item: { id: string }) => openRoute(focusLink(kind, item.id));
  const refs = React.useMemo<LiveRowRef[]>(
    () => groups.flatMap((g) => (g.rowKind ? g.changes.filter((c) => c.id).map((c) => ({ section: g.rowKind!, id: c.id! })) : [])),
    [groups]
  );
  const renderRow = useLiveRowRenderer(
    {
      ...stores,
      currentUserId,
      groupMembers,
      memberProfiles,
      onEditTask: openItem('task'),
      onEditGrocery: openItem('grocery'),
      onEditCost: openItem('cost'),
      onEditSetup: openItem('setup'),
      onNavigate: openRoute,
    },
    refs
  );

  return (
    <>
      {groups.map((g) => (
        <ChangeCard
          key={g.key}
          group={g}
          renderRow={renderRow}
          action={extras?.action?.(g) ?? null}
          rowExtra={extras?.rowExtra ? (id) => extras.rowExtra!(g, id) : undefined}
          onUndo={undoAddedOf(g, stores)}
        />
      ))}
    </>
  );
}

/** One module's changes: the caption, the rows (folded past a few) and Undo. */
function ChangeCard({
  group,
  renderRow,
  action,
  rowExtra,
  onUndo,
}: {
  group: ChangeGroup;
  renderRow: ((ref: LiveRowRef) => React.ReactNode | null) | null;
  action?: ChangeGroupAction | null;
  rowExtra?: (id: string) => Partial<LiveRowRef>;
  onUndo?: () => void;
}) {
  const openRoute = useOpenRoute();
  const fresh = React.useContext(FreshContext);
  const card = useChangeCard({ group, renderRow, onUndo });
  if (card.empty) return null;
  const Icon = sectionIconFor(group.module);
  const line = (c: AssistantChange, i: number) => {
    const live = renderRow && group.rowKind && c.id ? renderRow({ ...rowExtra?.(c.id), section: group.rowKind, id: c.id }) : null;
    if (live) return <React.Fragment key={c.id ?? i}>{live}</React.Fragment>;
    // No row of its own (or the item is gone): the summary line, opening the item where it lives.
    const href = changeHref(c, group);
    return (
      <ListItem
        key={c.id ?? i}
        className="items-center gap-3"
        onPress={href ? () => openRoute(href) : undefined}
        accessibilityRole={href ? 'link' : undefined}
      >
        <LeadingTile sectionId={group.module} Icon={Icon} size="sm" />
        <ListItemContent>
          <ListItemTitle numberOfLines={2} className={cn(c.verb === 'removed' && 'text-muted-foreground line-through')}>
            {c.summary}
          </ListItemTitle>
        </ListItemContent>
        {href ? (
          <ListItemTrailing className="mt-0">
            <ChevronRight size={16} className="text-muted-foreground" />
          </ListItemTrailing>
        ) : null}
      </ListItem>
    );
  };
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center gap-1.5 px-1">
        {group.title ? (
          <Text className="min-w-0 flex-1 text-micro-label uppercase text-muted-foreground">{group.title}</Text>
        ) : (
          <>
            <View className={cn('size-4 items-center justify-center rounded-full', card.undone ? 'bg-muted-foreground' : 'bg-success')}>
              {card.undone ? <Undo2 size={9} className="text-card" /> : <Check size={10} strokeWidth={3} className="text-card" />}
            </View>
            <Text className="min-w-0 flex-1 text-xs font-medium text-muted-foreground">{card.caption}</Text>
          </>
        )}
        {action && !onUndo ? (
          <Pressable onPress={action.run} accessibilityRole="button" hitSlop={8} className="h-8 justify-center rounded-lg px-2 active:bg-muted">
            <Text className="text-xs font-semibold text-primary">{action.label}</Text>
          </Pressable>
        ) : null}
        {card.undo ? (
          <Pressable
            onPress={() => {
              haptics.remove();
              card.undo?.();
            }}
            accessibilityRole="button"
            accessibilityLabel={card.undoLabel}
            hitSlop={8}
            className="h-8 justify-center rounded-lg px-2 active:bg-muted"
          >
            <Text className="text-xs font-medium text-foreground">Undo</Text>
          </Pressable>
        ) : null}
      </View>
      {!card.undone && (
        <View>
          <ListGroup>
            {card.shown.map(line)}
            {card.hidden > 0 && (
              <ListItem className="items-center justify-center" onPress={card.showAll} accessibilityRole="button">
                <Text className="text-sm font-medium text-foreground">Show all {card.total}</Text>
              </ListItem>
            )}
          </ListGroup>
          {fresh && <SpectrumOnce radius={24} />}
        </View>
      )}
    </View>
  );
}

/**
 * A suggested row (something not there yet, such as a missing ingredient):
 * the + or a swipe right adds it, a swipe left dismisses it as the section
 * says ("Have it", "Not needed"). The helper's brief and a reply's
 * suggest_items both use it; rows that already exist are their module's own
 * row instead.
 */
export function SuggestLine({
  title,
  meta,
  dismissLabel,
  onAdd,
  onDismiss,
}: {
  title: string;
  meta?: string | null;
  dismissLabel: string | null;
  onAdd: () => void;
  onDismiss: () => void;
}) {
  const add = () => {
    haptics.commit();
    onAdd();
  };
  return (
    <SwipeActions
      onSwipeRight={add}
      onSwipeLeft={
        dismissLabel
          ? () => {
              haptics.remove();
              onDismiss();
            }
          : undefined
      }
      right={{ bg: 'bg-success/15', activeBg: 'bg-success', icon: <Plus size={18} className="text-success" />, label: 'Add' }}
      left={dismissLabel ? { bg: 'bg-primary/15', activeBg: 'bg-primary', icon: dismissLabel === 'Have it' ? <PackageCheck size={18} className="text-primary" /> : <EyeOff size={18} className="text-primary" />, label: dismissLabel } : undefined}
    >
      <ListItem className="items-center gap-3">
        <Pressable
          onPress={add}
          accessibilityRole="button"
          accessibilityLabel={`Add ${title}`}
          hitSlop={6}
          className="h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-dashed border-primary/60 active:bg-primary/10"
        >
          <Plus size={16} className="text-primary" />
        </Pressable>
        <ListItemContent>
          <ListItemTitle>{title}</ListItemTitle>
          {meta ? (
            <ListItemMeta>
              <Text className="text-caption text-muted-foreground">{meta}</Text>
            </ListItemMeta>
          ) : null}
        </ListItemContent>
      </ListItem>
    </SwipeActions>
  );
}


/**
 * A reply's offered groceries (suggest_items): each a tap or a swipe from the
 * list, or swiped away as not needed. A row goes once its item is on the list.
 */
function SuggestCard({ group }: { group: SuggestGroup }) {
  const { group: household, currentUserId } = useDataCache();
  const { rows, addAll } = useSuggestedGroceries({ group, groupId: household?.id, currentUserId });
  if (rows.length === 0) return null;
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center gap-1.5 px-1">
        <Text className="min-w-0 flex-1 text-micro-label uppercase text-muted-foreground">{group.title}</Text>
        {addAll ? (
          <Pressable
            onPress={() => {
              haptics.commit();
              addAll();
            }}
            accessibilityRole="button"
            hitSlop={8}
            className="h-8 justify-center rounded-lg px-2 active:bg-muted"
          >
            <Text className="text-xs font-semibold text-primary">Add all</Text>
          </Pressable>
        ) : null}
      </View>
      <ListGroup>
        {rows.map((it) => (
          <SuggestLine
            key={it.name}
            title={it.name}
            meta={it.meta}
            dismissLabel="Not needed"
            onAdd={it.add}
            onDismiss={it.dismiss}
          />
        ))}
      </ListGroup>
    </View>
  );
}
