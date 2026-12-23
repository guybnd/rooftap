'use client';

import { useState, useEffect, useCallback } from 'react';
import { useDataCache } from '@/lib/data-cache';
import {
  STATUS_ORDER,
  summarize,
  SETUP_STATUS_LABEL,
  SETUP_STATUS_SEGMENTS,
  setupHeroCaption,
  useSetupPage,
  SETUP_PAGE_VIEWS,
  type SetupPageView,
  pageReady,
  setupMoney,
  type SetupItem,
  useAddedRows,
} from '@homeup/core';
import { ListGroup } from '@/components/ui/list-item';
import { SetupItemModal } from './setup-item-modal';
import { SortableSetupItem } from './setup-sortable-item';
import { SectionSearchBar } from '@/components/section-search-bar';
import { QuickAddCard } from './setup-quick-add';
import { BudgetSummary } from './budget-summary';
import { SegmentedBar } from './segmented-bar';
import { PulseTile } from '@/components/ui/pulse-tile';
import { PageHead } from '@/components/ui/page-head';
import { FloatingBar } from '@/components/ui/floating-bar';
import { ModuleSettingsButton } from '@/components/module-settings-sheet';
import { LeadingTile } from '@/components/ui/leading-tile';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { PopMenu, MenuItem, MenuLabel } from './pop-menu';
import { STATUS_FILL } from './setup-status';
import { Plus, RotateCw, Sparkles, Store, ChevronDown, CheckSquare, ArrowUpDown, Trash2, X } from "@/components/ui/icons";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useWideLayout } from '@/lib/desktop-layout';
import { CareView } from './care/care-view';
import { cn } from '@/lib/utils';
import { CommentLink } from '@/components/comment-link';
import { FocusFlash } from '@/components/focus-flash';
import { OpenLink } from '@/components/open-link';
import { SkeletonPage } from "@/components/ui/skeleton";

// The page's items, filters, rooms and changes are core useSetupPage, shared
// with the phone; this file only renders.

// Header and filter controls share one height: 44px on phones (M2), compact
// on desktop.
const CONTROL_H = 'h-11 sm:h-9';

const BAR_BUTTON =
  'flex h-9 shrink-0 items-center gap-1 rounded-lg border border-border bg-secondary/60 px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary';

export default function SetupPage() {
  const { group, loading: cacheLoading, currentUserId, groupMembers, memberProfiles } = useDataCache();

  const page = useSetupPage({ groupId: group?.id, currentUserId, restoreAfterMount: true });
  const { items: allSetupItems, stores, addStore, filters, modes, rooms, roomNames, overall, storeTrip, bulk, sheet, starter, notice } = page;
  const { search, setSearch, roomFilter, setRoomFilter, storeFilter, setStoreFilter, statusSegment, setStatusSegment, mineOnly, toggleMineOnly } = filters;
  const { collapsedRooms, toggleRoomCollapsed, selectMode, toggleSelectMode, selectedIds, toggleSelect, clearOrExitSelect, reorderMode, startReorder, exitReorder } = modes;

  // Home care (module `home-care`) is Setup's second view: ?view=care, so a
  // care reminder opened from Home or a push lands on it.
  const [view, setView] = useState<SetupPageView>('setup');
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'care') setView('care');
  }, []);
  const switchView = useCallback((next: SetupPageView) => {
    setView(next);
    const url = new URL(window.location.href);
    if (next === 'care') url.searchParams.set('view', 'care');
    else url.searchParams.delete('view');
    window.history.replaceState(window.history.state, '', url);
  }, []);

  const wide = useWideLayout();
  const [addedRows, noteAdded] = useAddedRows();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleReorder = (roomItems: SetupItem[], event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    page.move(roomItems, roomItems.findIndex((i) => i.id === active.id), roomItems.findIndex((i) => i.id === over.id));
  };

  if (cacheLoading || !pageReady(page.loaded, allSetupItems)) {
    return <SkeletonPage />;
  }

  if (!group) {
    return <div className="p-6 text-muted-foreground">No group selected</div>;
  }

  const selectControlClass = `${CONTROL_H} w-full min-w-0 rounded-lg border border-input bg-input px-3 text-xs font-medium text-foreground focus:outline-none focus:border-ring sm:w-auto`;
  const headerButtonClass = `flex ${CONTROL_H} items-center justify-center gap-1.5 rounded-xl border text-sm font-medium transition-colors`;

  const viewSwitch = page.careOn ? (
    <SegmentedControl
      options={SETUP_PAGE_VIEWS}
      value={view}
      onChange={switchView}
      size="sm"
      ariaLabel="Home Setup view"
      className="w-full sm:w-auto"
    />
  ) : null;

  // A search hit opens its item, also from the Home care view.
  const openLink = (
    <OpenLink
      param="open"
      ready={(id) => allSetupItems.some((i) => i.id === id)}
      onOpen={(id) => {
        setView('setup');
        page.edit(allSetupItems.find((i) => i.id === id)!);
      }}
    />
  );

  if (page.careOn && view === 'care') {
    return (
      <div className={cn('space-y-5 p-4 md:p-6 mx-auto pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-5xl')}>
        <FocusFlash />
        {openLink}
        <CommentLink kind="setup" items={allSetupItems} />
        <CareView
          above={viewSwitch}
          groupId={group?.id}
          currentUserId={currentUserId}
          region={group?.region}
          groupMembers={groupMembers}
          memberProfiles={memberProfiles}
          setupRooms={roomNames}
        />
      </div>
    );
  }

  return (
    <div className={cn('space-y-5 p-4 md:p-6 mx-auto pb-24', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-5xl')}>
      <FocusFlash />
      {openLink}
      <CommentLink kind="setup" items={allSetupItems} />
      {/* Hearth v2 (Pulse, H1): what's still to get is the page's Hero lede,
          with its own meter once something is done (H3); the actions sit
          beside it. Title + tagline stay removed (FLUX-187/190): the nav
          names the section. */}
      <PageHead
        above={viewSwitch}
        value={overall.outstanding}
        label="to get"
        meter={page.doneCount > 0 ? { done: page.doneCount, total: overall.total } : undefined}
        caption={setupHeroCaption(overall, setupMoney)}
        actions={
          <>
            {reorderMode ? (
              <button
                onClick={exitReorder}
                className={`${headerButtonClass} border-primary/40 bg-primary/15 px-4 text-primary`}
              >
                Done
              </button>
            ) : (
              allSetupItems.length > 0 && (
                <button
                  onClick={toggleSelectMode}
                  aria-pressed={selectMode}
                  className={`${headerButtonClass} px-3.5 ${
                    selectMode
                      ? 'border-primary/40 bg-primary/15 text-primary'
                      : 'border-border bg-secondary text-secondary-foreground hover:bg-accent'
                  }`}
                >
                  <CheckSquare className="h-4 w-4" />
                  {selectMode ? 'Done' : 'Select'}
                </button>
              )
            )}
            <button
              onClick={() => void page.refresh()}
              className={`${headerButtonClass} aspect-square border-border bg-secondary text-secondary-foreground hover:bg-accent`}
              aria-label="Refresh"
            >
              <RotateCw className="h-4 w-4" />
            </button>
            <ModuleSettingsButton moduleId="setup" className={`${headerButtonClass} aspect-square w-auto border-border bg-secondary text-secondary-foreground hover:bg-accent`} />
            <button
              onClick={page.add}
              aria-label="Add item"
              className={`${headerButtonClass} border-transparent bg-primary px-4 text-primary-foreground hover:bg-primary/80`}
            >
              <Plus className="h-4 w-4" />
              {/* The short name leaves the number its room on the folded bar, as on the phone. */}
              <span>
                Add<span className="hidden md:inline"> item</span>
              </span>
            </button>
          </>
        }
      />

      {/* Pulse strip (Hearth 5 / FLUX-277): per-room bars stay local (H3).
          With a single room its tile would restate the Hero number (H1), so
          room tiles show only once there are two or more rooms. */}
      {overall.total > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {page.topRooms.length > 1 &&
            page.topRooms.map((r) => (
              <PulseTile
                key={r.room}
                label={r.room}
                value={r.outstanding > 0 ? `${r.outstanding} left` : 'Done'}
                meter={{ value: r.total - r.outstanding, total: r.total }}
                tone={r.outstanding === 0 ? 'success' : 'neutral'}
              />
            ))}
          <PulseTile
            label="Budget left"
            value={setupMoney(Math.max(0, overall.est - overall.spent))}
            meter={{ value: overall.spent, total: overall.est }}
            tone={overall.spent > overall.est ? 'danger' : 'neutral'}
          />
        </div>
      )}

      {notice && (
        <div className="rounded-3xl border border-border/60 bg-card px-4 py-3 text-sm text-foreground shadow-[var(--card-shadow)]">
          {notice}
        </div>
      )}

      {reorderMode && (
        <div className="rounded-3xl border border-border/60 bg-card px-4 py-3 text-sm text-muted-foreground shadow-[var(--card-shadow)]">
          Drag the handle to reorder items within a room
        </div>
      )}

      {/* Filters (H5): owned by the item list below, not a floating panel —
          inset controls sitting directly above the list they scope, no
          second border level (H4). Only position changed; behavior identical. */}
      {allSetupItems.length > 0 && !reorderMode && (
        <div className="space-y-2.5">
          <SectionSearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search items…"
            className="max-w-none"
          />
          <div className="flex items-center gap-2">
            <SegmentedControl
              options={SETUP_STATUS_SEGMENTS}
              value={statusSegment}
              onChange={setStatusSegment}
              size="sm"
              ariaLabel="Filter by status"
              className={`${CONTROL_H} flex-1 sm:flex-none`}
            />
            <button
              onClick={toggleMineOnly}
              aria-pressed={mineOnly}
              className={`${CONTROL_H} shrink-0 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                mineOnly
                  ? 'border-primary/40 bg-primary/15 text-primary'
                  : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              Mine only
            </button>
          </div>

          <div className={`grid gap-2 sm:flex ${stores.length > 0 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <select
              value={roomFilter ?? ''}
              onChange={(e) => setRoomFilter(e.target.value || null)}
              className={selectControlClass}
              aria-label="Room"
            >
              <option value="">All rooms</option>
              {roomNames.map((room) => (
                <option key={room} value={room}>{room}</option>
              ))}
            </select>

            {stores.length > 0 && (
              <select
                value={storeFilter ?? ''}
                onChange={(e) => setStoreFilter(e.target.value || null)}
                className={selectControlClass}
                aria-label="Store"
              >
                <option value="">All stores</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {/* Store shopping-trip summary */}
      {storeTrip && (() => {
        const trip = storeTrip;
        const bought = trip.total - trip.outstanding;
        const storeName = trip.storeName;
        return (
          // H2: a neutral card with the Setup tile; coral is for controls.
          <div className="sticky top-16 z-20 space-y-2.5 md:top-0 rounded-3xl border border-border/60 bg-card px-4 py-3 shadow-[var(--card-shadow)]">
            <div className="flex items-center gap-3">
              <LeadingTile sectionId="setup" Icon={Store} size="md" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-foreground">{storeName}</div>
                <div className="text-xs tabular-nums text-muted-foreground">
                  {bought} of {trip.total} bought
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <span className="text-sm font-semibold text-foreground">{setupMoney(trip.est)}</span>
                <span className="ml-1 text-xs text-muted-foreground">est</span>
              </div>
            </div>
            <SegmentedBar counts={trip.counts} />
          </div>
        );
      })()}

      {/* Items grouped by room. Hearth §13.7 "Desktop shell": on a wide
          screen the rooms flow into columns, like Groceries' aisles. */}
      <div className={wide && rooms.size > 0 ? 'columns-2 gap-5 xl:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid' : 'space-y-3'}>
        {rooms.size === 0 ? (
          <div className="space-y-3 rounded-3xl border border-border/60 bg-card p-10 text-center shadow-[var(--card-shadow)]">
            <p className="text-muted-foreground">
              {allSetupItems.length === 0
                ? 'No setup items yet. Add items room by room, or start from a ready-made list.'
                : 'No items match the current filters.'}
            </p>
            {allSetupItems.length === 0 && (
              <button
                onClick={starter.seed}
                disabled={starter.isSeeding}
                className={`inline-flex ${CONTROL_H} items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 text-sm font-medium text-secondary-foreground transition-colors hover:bg-accent disabled:opacity-50`}
              >
                <Sparkles className="h-4 w-4" />
                {starter.isSeeding ? 'Adding…' : 'Add starter items'}
              </button>
            )}
          </div>
        ) : (
          Array.from(rooms.entries()).map(([room, roomItems]) => {
            const collapsed = collapsedRooms.has(room);
            const roll = summarize(roomItems);
            return (
              // H4: no group-level border here — the header is plain text/controls
              // sitting above the single bordered `ListGroup` for this room's items.
              <div key={room}>
                <button
                  onClick={() => toggleRoomCollapsed(room)}
                  aria-expanded={!collapsed}
                  className="flex min-h-11 w-full items-center gap-3 px-1 py-2 text-left"
                >
                  <ChevronDown
                    className={`h-4 w-4 text-muted-foreground flex-shrink-0 transition-transform ${collapsed ? '-rotate-90' : ''}`}
                  />
                  <span className="flex-shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                    {room} <span className="tabular-nums">({roomItems.length})</span>
                  </span>
                  <span className="hidden sm:block flex-1 max-w-[180px]">
                    <SegmentedBar counts={roll.counts} />
                  </span>
                  <span className="ml-auto text-xs tabular-nums text-muted-foreground flex-shrink-0">
                    <span className="text-foreground font-medium">{setupMoney(roll.est)}</span>
                    {roll.outstanding > 0 && (
                      <span className="text-muted-foreground"> · {roll.outstanding} to buy</span>
                    )}
                  </span>
                </button>

                {!collapsed && (
                  <div className="pb-3 space-y-2">
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={(event) => handleReorder(roomItems, event)}
                    >
                      <SortableContext items={roomItems.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                        <ListGroup keep={addedRows}>
                          {roomItems.map((item) => (
                            <SortableSetupItem
                              key={item.id}
                              item={item}
                              reorderMode={reorderMode}
                              commentSummary={page.commentSummaries[item.id]}
                              docLink={page.docOf(item.id)}
                              groupId={group.id}
                              stores={stores}
                              selectMode={selectMode}
                              selected={selectedIds.has(item.id)}
                              onToggleSelect={toggleSelect}
                              onUpdate={(next) => page.patchRow(next.id, next)}
                              onDelete={page.softDeleteRow}
                              onEdit={page.edit}
                              onCommentsChanged={page.refreshComments}
                              onStoreCreated={addStore}
                            />
                          ))}
                        </ListGroup>
                      </SortableContext>
                    </DndContext>
                    {!selectMode && !reorderMode && (
                      <QuickAddCard
                        groupId={group.id}
                        room={room}
                        onCreated={(item) => {
                          page.writeRow(item);
                          noteAdded(item.id);
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Budget summary */}
      {allSetupItems.length > 0 && (
        <div>
          <h2 className="mb-1 flex min-h-11 items-center px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Budget
          </h2>
          <BudgetSummary items={allSetupItems} />
        </div>
      )}

      {/* Select-mode action bar (mirrors mobile): Reorder needs no selection,
          so the bar shows for the whole of select mode; bulk edits join it
          once something is checked. */}
      {selectMode && (
        <FloatingBar className="flex max-w-[calc(100vw-2rem)] items-center gap-1.5 rounded-2xl border border-border bg-popover px-2.5 py-2 shadow-xl shadow-black/40">
          <span className="whitespace-nowrap px-1.5 text-sm tabular-nums text-foreground">
            {bulk.label}
          </span>

          {selectedIds.size === 0 && (
            <button
              onClick={startReorder}
              className={BAR_BUTTON}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              Reorder
            </button>
          )}

          {selectedIds.size > 0 && (
            <>
              <PopMenu
                align="left"
                width="w-40"
                triggerLabel="Set status"
                triggerClassName={BAR_BUTTON}
                trigger={<>Status <ChevronDown className="h-3.5 w-3.5" /></>}
              >
                {(close) => (
                  <>
                    <MenuLabel>Set status</MenuLabel>
                    {STATUS_ORDER.map((s) => (
                      <MenuItem
                        key={s}
                        icon={<span className={`h-2.5 w-2.5 rounded-full ${STATUS_FILL[s]}`} />}
                        onClick={() => {
                          bulk.update({ status: s });
                          close();
                        }}
                      >
                        {SETUP_STATUS_LABEL[s]}
                      </MenuItem>
                    ))}
                  </>
                )}
              </PopMenu>

              {stores.length > 0 && (
                <PopMenu
                  align="left"
                  width="w-44"
                  triggerLabel="Set store"
                  triggerClassName={BAR_BUTTON}
                  trigger={<>Store <ChevronDown className="h-3.5 w-3.5" /></>}
                >
                  {(close) => (
                    <>
                      <MenuLabel>Set store</MenuLabel>
                      <MenuItem
                        onClick={() => {
                          bulk.update({ store_id: null });
                          close();
                        }}
                      >
                        No store
                      </MenuItem>
                      {stores.map((s) => (
                        <MenuItem
                          key={s.id}
                          onClick={() => {
                            bulk.update({ store_id: s.id });
                            close();
                          }}
                        >
                          {s.name}
                        </MenuItem>
                      ))}
                    </>
                  )}
                </PopMenu>
              )}

              {/* E4: destructive is danger text, no fill. */}
              <button onClick={() => void bulk.remove()} className={`${BAR_BUTTON} text-destructive`}>
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </>
          )}

          <button
            onClick={clearOrExitSelect}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={selectedIds.size > 0 ? 'Clear selection' : 'Exit select mode'}
          >
            <X className="h-4 w-4" />
          </button>
        </FloatingBar>
      )}

      <SetupItemModal
        key={sheet.key}
        isOpen={sheet.open}
        item={sheet.item}
        groupId={group.id}
        existingRooms={roomNames}
        stores={stores}
        onStoreCreated={addStore}
        onClose={sheet.close}
        onSave={(saved) => {
          page.writeRow(saved);
          noteAdded(saved.id);
          sheet.close();
        }}
        onDelete={() => {
          if (sheet.item) page.softDeleteRow(sheet.item.id);
          sheet.close();
        }}
      />
    </div>
  );
}
