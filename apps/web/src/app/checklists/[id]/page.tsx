'use client';

// FLUX-156: Checklists — checklist detail (the cross-section nexus).
//
// Owns: item add/check/uncheck/reorder/delete with per-item attribution; the date
// attribute ↔ linked dashboard to-do; Shopping cost logging into cost_items;
// checklist↔task completion sync; Repeating cadence/renewal settings + client-side
// auto-renewal on load; manual "Start again". All row shapes and rules come from
// @/lib/checklists so every surface agrees on them.

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { LoadingPage } from "@/components/ui/page-loading";
import { ArrowLeft, ChevronLeft, ChevronRight, MoreHorizontal, CalendarDays, RotateCcw, X } from "@/components/ui/icons";
import { useDataCache } from '@/lib/data-cache';
import { availableSortModes, CHECKLIST_SORT_LABELS, RENEWAL_MODES, useChecklistPage } from '@homeup/core';
import { navLinkClickHandler } from '@/lib/view-transitions';
import { PopMenu, MenuItem, MenuLabel, MenuDivider } from '@/app/setup/pop-menu';
import { useModuleSettingsSheet } from '@/components/module-settings-sheet';
import { EditableText } from '@/components/ui/editable-text';
import { LeadingTile } from '@/components/ui/leading-tile';
import { Switch } from '@/components/ui/switch';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DatePicker } from '@/components/date-picker';
import { ChecklistItemList } from '@/components/checklist-item-list';
import { cn } from '@/lib/utils';
import { useWideLayout } from '@/lib/desktop-layout';
import { checklistTypeIcon } from '../checklist-ui';

// Hearth §7 (E3): every sub-panel opens with a way back to the property list
// without closing the sheet — same idiom as apps/web/src/app/tasks/task-row.tsx's
// BackRow/PropertyValue (local per-file, no pop-menu.tsx change).
function BackRow({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <MenuItem icon={<ChevronLeft className="h-3.5 w-3.5" />} onClick={onBack}>
      {label}
    </MenuItem>
  );
}

function PropertyValue({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-1 text-muted-foreground">
      <span className="max-w-[9rem] truncate text-xs font-medium">{children}</span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0" />
    </span>
  );
}

export default function ChecklistDetailPage() {
  const router = useRouter();
  const wide = useWideLayout();
  const params = useParams<{ id: string }>();
  const checklistId = params.id;
  const { group, currentUserId, memberProfiles, userSettings, loading: cacheLoading } = useDataCache();
  const page = useChecklistPage({
    checklistId,
    groupId: group?.id,
    currentUserId,
    userSettings,
    openList: (id, { replace }) => (replace ? router.replace : router.push)(`/checklists/${id}`),
    leave: () => router.push('/checklists'),
  });
  const { checklist, orderedItems, viewPrefs, progress, spend, items, date, repeat, renewal } = page;

  const [menuOpen, setMenuOpen] = useState(false);
  const settings = useModuleSettingsSheet('checklists');
  const [menuView, setMenuView] = useState<'menu' | 'sort'>('menu');
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  // HOUP-328: Rename lives in the menu but edits the header h1 in place —
  // a controlled EditableText so the menu can flip it into edit mode.
  const [titleEditing, setTitleEditing] = useState(false);

  /** A menu row that acts on the items, then closes the menu. */
  const thenClose = (act: () => void) => () => {
    act();
    setMenuOpen(false);
  };

  if (cacheLoading || !page.ready) return <LoadingPage />;
  if (!group) return <div className="p-6 text-muted-foreground">No group selected</div>;
  if (!checklist)
    return (
      <div className="p-6 text-muted-foreground">
        Checklist not found.{' '}
        <Link href="/checklists" className="text-primary hover:text-primary/80">
          Back to all checklists
        </Link>
      </div>
    );

  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  const TypeIcon = checklistTypeIcon(checklist.type);

  return (
    <div className={cn('mx-auto space-y-4 p-4 md:p-6 pb-24', wide ? 'max-w-6xl lg:px-8' : 'max-w-2xl')}>
      {settings.sheet}
      {/* Header */}
      <div className="flex items-center gap-2">
        <Link
          href="/checklists"
          aria-label="Back to checklists"
          className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={navLinkClickHandler('back', router, '/checklists')}
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        {/* v2 (E1): the header wears the same tile the row does, so opening
            a list feels like zooming into it. */}
        <LeadingTile sectionId="checklists" Icon={TypeIcon} size="md" />
        {/* HOUP-328: Rename (menu) flips this into edit mode via the
            controlled `editing` prop — same click-to-edit primitive as
            every other editable field, just entered from the menu instead
            of a direct tap since the title is a rare edit (Decision M1). */}
        <h1 className="min-w-0 flex-1 truncate">
          <EditableText
            value={checklist.title}
            onCommit={page.rename}
            editing={titleEditing}
            onEditingChange={setTitleEditing}
            triggerClassName="block min-w-0 truncate text-2xl font-bold text-foreground"
            inputClassName="w-full min-w-0 rounded-lg border border-ring bg-input px-2 py-1 text-2xl font-bold text-foreground focus:outline-none"
          />
        </h1>
        {/* D3: the resting Trash2 moves into the menu's Danger group. */}
        <PopMenu
          trigger={<MoreHorizontal className="h-4 w-4" />}
          triggerClassName="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
          triggerLabel="More"
          mobileSheet
          open={menuOpen}
          onOpenChange={(open) => {
            setMenuOpen(open);
            if (open) setMenuView('menu');
          }}
        >
          {(close) =>
            menuView === 'menu' ? (
              <>
                <MenuLabel>List</MenuLabel>
                <MenuItem
                  onClick={() => setMenuView('sort')}
                  trailing={<PropertyValue>{CHECKLIST_SORT_LABELS[viewPrefs.sortMode]}</PropertyValue>}
                >
                  Sort
                </MenuItem>
                {/* D6: web's menu uses MenuItem active rather than a Switch. */}
                <MenuItem onClick={() => viewPrefs.setCompletedToBottom(!viewPrefs.completedToBottom)} active={viewPrefs.completedToBottom}>
                  Completed to bottom
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    close();
                    setTitleEditing(true);
                  }}
                  trailing={<PropertyValue>{checklist.title}</PropertyValue>}
                >
                  Rename
                </MenuItem>

                <MenuDivider />

                <MenuLabel>Items</MenuLabel>
                {page.openCount > 0 && <MenuItem onClick={thenClose(page.checkAll)}>Check all</MenuItem>}
                {page.doneCount > 0 && <MenuItem onClick={thenClose(page.uncheckAll)}>Uncheck all</MenuItem>}
                <MenuItem onClick={thenClose(page.clearCompleted)} disabled={page.doneCount === 0}>
                  {`Clear completed · ${page.doneCount}`}
                </MenuItem>

                {settings.available && (
                  <>
                    <MenuDivider />
                    {/* The defaults for every list; Sort and Completed to bottom above are this list's. */}
                    <MenuItem
                      onClick={() => {
                        close();
                        settings.open();
                      }}
                    >
                      {settings.label}
                    </MenuItem>
                  </>
                )}

                <MenuDivider />

                <MenuLabel>Danger</MenuLabel>
                <MenuItem
                  danger
                  onClick={() => {
                    close();
                    void page.remove();
                  }}
                >
                  Delete list
                </MenuItem>
              </>
            ) : (
              <>
                <BackRow onBack={() => setMenuView('menu')} label="Sort" />
                {availableSortModes(checklist.type).map((mode) => (
                  <MenuItem
                    key={mode}
                    active={viewPrefs.sortMode === mode}
                    onClick={() => {
                      viewPrefs.setSortMode(mode);
                      setMenuView('menu');
                    }}
                  >
                    {CHECKLIST_SORT_LABELS[mode]}
                  </MenuItem>
                ))}
              </>
            )
          }
        </PopMenu>
      </div>

      {/* Repeating: due-to-renew card (explicit renewal, no passive side
          effect). H2: a neutral card with the section tile; its button is the
          screen's one primary action while it shows. */}
      {renewal && (
        <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-border/60 bg-card px-4 py-3 shadow-[var(--card-shadow)]">
          <LeadingTile sectionId="checklists" Icon={RotateCcw} size="md" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-foreground">Due to renew</div>
            <div className="text-xs text-muted-foreground">
              {renewal.text}
            </div>
          </div>
          <button
            type="button"
            onClick={renewal.run}
            className="inline-flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"
          >
            {renewal.button}
          </button>
        </div>
      )}

      {/* Hearth §13.7 "Desktop shell": on a wide screen the list's settings
          hold still on the left and the items run down the right. */}
      <div className={wide ? 'grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-6' : 'space-y-4'}>
      <div className={cn(wide && 'sticky top-4')}>
      {/* Meta + progress: one v2 card, hairline dividers between its rows (H4). */}
      <div className="rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)]">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className={cn(page.state.done && 'font-medium text-success')}>{page.state.label}</span>
          <span className="tabular-nums">
            {progress.done} of {progress.total} done
            {spend && (
              <>
                {' · '}
                <span className="text-foreground">{spend.spent}</span>
                {` of ${spend.total}`}
              </>
            )}
          </span>
        </div>
        {progress.total > 0 && (
          <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-success transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}

        {/* Date property row (E2): shows its value, opens a picker in place,
            the same date sheet mobile uses. */}
        <div className="mt-3 border-t border-border/60 pt-1">
          <PopMenu
            open={dateMenuOpen}
            onOpenChange={setDateMenuOpen}
            mobileSheet
            align="right"
            width="w-72"
            triggerLabel={date.label}
            triggerClassName="flex min-h-11 w-full items-center gap-3 text-left text-sm"
            trigger={
              <>
                <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="flex-1 text-foreground">{date.label}</span>
                <span className={cn('text-xs', date.className)}>{date.text}</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </>
            }
          >
            {(close) => (
              <>
                <MenuLabel>{date.label}</MenuLabel>
                <div className="px-2 pb-2">
                  <DatePicker
                    value={date.value}
                    onChange={date.set}
                    emptyLabel="No date"
                  />
                </div>
                {date.value && (
                  <>
                    <MenuDivider />
                    <MenuItem
                      danger
                      icon={<X className="h-3.5 w-3.5" />}
                      onClick={() => {
                        date.set(null);
                        close();
                      }}
                    >
                      Remove date
                    </MenuItem>
                  </>
                )}
              </>
            )}
          </PopMenu>
        </div>

        {/* Shopping: cost logging toggle */}
        {page.logsCosts && (
          <div className="flex min-h-11 items-center gap-3 border-t border-border/60 text-sm text-foreground">
            <span className="flex-1">Log checked items in Costs</span>
            <Switch checked={checklist.log_costs} onChange={page.setLogCosts} label="Log checked items in Costs" />
          </div>
        )}

        {/* Repeating: cadence + renewal mode */}
        {checklist.type === 'repeating' && (
          <div className="space-y-2 border-t border-border/60 pt-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <RotateCcw className="h-4 w-4 text-muted-foreground" />
              Repeats every
              <input
                type="number"
                min={1}
                value={repeat.days}
                onChange={(e) => repeat.setDays(e.target.value)}
                aria-label="Repeat every N days"
                className="h-9 w-16 rounded-lg border border-border bg-input px-2 text-sm tabular-nums text-foreground focus:border-primary focus:outline-none"
              />
              days
            </div>
            <SegmentedControl
              options={RENEWAL_MODES.map((m) => ({ value: m, label: m === 'clone' ? 'Clone a fresh copy' : 'Reset in place' }))}
              value={repeat.mode}
              onChange={repeat.setMode}
              ariaLabel="Renewal"
            />
            <p className="text-xs text-muted-foreground">{repeat.hint}</p>
          </div>
        )}
      </div>
      </div>

      <div className="space-y-4">
      {/* Items — HOUP-332: shared ChecklistItemList primitive (also used by
          the /tasks + home-hero inline panel) owns resting rows + the add
          well; the manual-sort move arrows stay detail-only via `onMove`. */}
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
        onMove={(item, dir) => items.moveTo(item, orderedItems.indexOf(item) + dir)}
        onReorder={items.moveTo}
        memberProfiles={memberProfiles}
      />

      {/* Start again (when complete or archived) */}
      {page.canStartAgain && (
        <button
          type="button"
          onClick={page.startAgain}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-muted px-4 text-sm font-medium text-foreground hover:bg-accent"
        >
          <RotateCcw className="h-4 w-4" />
          Start again
        </button>
      )}
      </div>
      </div>
    </div>
  );
}
