'use client';

// What a reply changed, under the reply (Guy, Nov 7): each changed item as
// its module's REAL row, read live from the household's stores, so a task
// Rooftap added can be ticked, snoozed or right-clicked for its menu right
// here, the same as on its own page (useLiveRowRenderer, shared with the
// capture sheet's search results). A caption names what happened ("Added to
// Tasks") with Undo for things just added. Past CHANGES_SHOWN items the rest
// fold under "Show all". A change with no row of its own (a meal plan night,
// a calendar event) shows its summary line and opens its module.
// Phone twin: apps/mobile/src/features/assistant/chat-changes.tsx.
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronRight, EyeOff, PackageCheck, Plus, Undo2 } from "@/components/ui/icons";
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
import { cn } from '@/lib/utils';
import { sectionIconFor } from '@/lib/section-icons';
import { LeadingTile } from '@/components/ui/leading-tile';
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { SwipeActions } from '@/components/ui/swipe-actions';
import { useDataCache } from '@/lib/data-cache';
import { createClient } from '@/lib/supabase/client';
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
  const groups = useMemo(() => replyGroups(changes, shown), [changes, shown]);
  // Things it offers to add (suggest_items) come last: they are the next step.
  const offers = useMemo(() => suggestGroups(shown), [shown]);
  if (!groups.length && !offers.length) return null;
  return (
    <FreshContext.Provider value={fresh}>
      <div className="mt-2.5 flex flex-col gap-2.5">
        {groups.some((g) => g.rowKind) ? <LiveChanges groups={groups} extras={extras} /> : groups.map((g) => <ChangeCard key={g.key} group={g} renderRow={null} action={extras?.action?.(g) ?? null} />)}
        {offers.map((g) => (
          <SuggestCard key={g.key} group={g} />
        ))}
      </div>
    </FreshContext.Provider>
  );
}

const FreshContext = createContext(false);

/** Opens the stores the rows read only when a reply changed something that has a row. */
function LiveChanges({ groups, extras }: { groups: ChangeGroup[]; extras?: ChatChangesExtras }) {
  const { group, currentUserId } = useDataCache();
  return (
    <WithLiveStores groups={groups} groupId={group?.id} currentUserId={currentUserId} getClient={createClient}>
      {(stores) => <LiveChangesBody groups={groups} extras={extras} stores={stores} />}
    </WithLiveStores>
  );
}

function LiveChangesBody({ groups, extras, stores }: { groups: ChangeGroup[]; extras?: ChatChangesExtras; stores: LiveStores }) {
  const { currentUserId, groupMembers, memberProfiles } = useDataCache();
  const router = useRouter();

  // An item's full editor lives on its own page; the row's quick edits work here.
  // A tap opens the item in its own list, scrolled to it (focusLink).
  const openItem = (kind: FocusKind) => (item: { id: string }) => router.push(focusLink(kind, item.id));
  const renderRow = useLiveRowRenderer({
    ...stores,
    currentUserId,
    groupMembers,
    memberProfiles,
    onEditTask: openItem('task'),
    onEditGrocery: openItem('grocery'),
    onEditCost: openItem('cost'),
    onEditSetup: openItem('setup'),
    onBeforeNavigate: () => {},
  });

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
  renderRow: ((ref: LiveRowRef) => ReactNode | null) | null;
  action?: ChangeGroupAction | null;
  rowExtra?: (id: string) => Partial<LiveRowRef>;
  onUndo?: () => void;
}) {
  const router = useRouter();
  const fresh = useContext(FreshContext);
  const card = useChangeCard({ group, renderRow, onUndo });
  if (card.empty) return null;
  const Icon = sectionIconFor(group.module);
  const line = (c: AssistantChange, i: number) => {
    const live = renderRow && group.rowKind && c.id ? renderRow({ ...rowExtra?.(c.id), section: group.rowKind, id: c.id }) : null;
    if (live) return <div key={c.id ?? i}>{live}</div>;
    // No row of its own (or the item is gone): the summary line, opening the item where it lives.
    const href = changeHref(c, group);
    const body = (
      <>
        <LeadingTile sectionId={group.module} Icon={Icon} size="sm" />
        <ListItemContent>
          <ListItemTitle>
            <span className={cn(c.verb === 'removed' && 'text-muted-foreground line-through')}>{c.summary}</span>
          </ListItemTitle>
        </ListItemContent>
        {href ? (
          <ListItemTrailing>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </ListItemTrailing>
        ) : null}
      </>
    );
    return href ? (
      <ListItem key={c.id ?? i} asChild>
        <button type="button" className="cursor-pointer text-left" onClick={() => router.push(href)}>
          {body}
        </button>
      </ListItem>
    ) : (
      <ListItem key={c.id ?? i}>{body}</ListItem>
    );
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 px-1">
        {group.title ? (
          <span className="min-w-0 flex-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{group.title}</span>
        ) : (
          <>
            <span className={cn('grid size-4 place-items-center rounded-full text-card', card.undone ? 'bg-muted-foreground' : 'bg-success')}>
              {card.undone ? <Undo2 className="size-2.5" /> : <Check className="size-2.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1 text-xs font-medium text-muted-foreground">{card.caption}</span>
          </>
        )}
        {action && !onUndo ? (
          <button
            type="button"
            onClick={action.run}
            className="h-8 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-muted"
          >
            {action.label}
          </button>
        ) : null}
        {card.undo ? (
          <button
            type="button"
            onClick={card.undo}
            aria-label={card.undoLabel}
            className="h-8 rounded-lg px-2 text-xs font-medium text-foreground hover:bg-muted"
          >
            Undo
          </button>
        ) : null}
      </div>
      {!card.undone && (
        <ListGroup className={cn(fresh && 'spectrum-once relative')}>
          {card.shown.map(line)}
          {card.hidden > 0 && (
            <ListItem asChild>
              <button type="button" className="cursor-pointer justify-center text-sm font-medium text-foreground" onClick={card.showAll}>
                Show all {card.total}
              </button>
            </ListItem>
          )}
        </ListGroup>
      )}
    </div>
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
  return (
    <SwipeActions
      onSwipeRight={onAdd}
      onSwipeLeft={dismissLabel ? onDismiss : undefined}
      right={{ bg: 'bg-success/70', activeBg: 'bg-success', icon: <Plus className="h-5 w-5 text-white" />, label: 'Add' }}
      left={dismissLabel ? { bg: 'bg-primary/70', activeBg: 'bg-primary', icon: dismissLabel === 'Have it' ? <PackageCheck className="h-5 w-5 text-white" /> : <EyeOff className="h-5 w-5 text-white" />, label: dismissLabel } : undefined}
    >
      <ListItem className="group">
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add ${title}`}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-primary/60 text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Plus className="size-4" />
        </button>
        <ListItemContent>
          <ListItemTitle>
            <span className="text-foreground">{title}</span>
          </ListItemTitle>
          {meta && <ListItemMeta>{meta}</ListItemMeta>}
        </ListItemContent>
        {dismissLabel && (
          <ListItemTrailing>
            {/* With a mouse there is no swipe: the dismiss shows on hover. */}
            <button
              type="button"
              onClick={onDismiss}
              className="hidden h-8 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:inline-flex group-hover:inline-flex md:items-center"
            >
              {dismissLabel}
            </button>
          </ListItemTrailing>
        )}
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
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 px-1">
        <span className="min-w-0 flex-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{group.title}</span>
        {addAll && (
          <button type="button" onClick={addAll} className="h-8 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-muted">
            Add all
          </button>
        )}
      </div>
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
    </div>
  );
}
