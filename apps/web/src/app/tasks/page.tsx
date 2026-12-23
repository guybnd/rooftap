'use client';

import { pageReady, useTasksPage, type TaskListGroup } from '@homeup/core';
import { PageHead } from '@/components/ui/page-head';
import { HelperMenuItem } from '@/components/helper-button';
import { LeadingTile } from '@/components/ui/leading-tile';
import { useState, useEffect } from 'react';
import { useDataCache } from '@/lib/data-cache';
import { TASK_WHO_FILTERS } from '@homeup/core';
import {
  RotateCw,
  Sparkles,
  CalendarClock,
  AlertTriangle,
  MoreHorizontal,
  CalendarDays,
  Users,
  Search,
  X,
  ChevronDown,
  ChevronRight,
  Settings as SettingsIcon,
  ListChecks,
} from "@/components/ui/icons";
import { useModuleSettingsSheet } from '@/components/module-settings-sheet';
import { HouseholdTaskModal } from './household-task-modal';
import { TaskRow } from './task-row';
import { CommentLink } from '@/components/comment-link';
import { TaskQuickAdd } from './task-quick-add';
import { ListGroup } from '@/components/ui/list-item';
import { SectionSearchBar } from '@/components/section-search-bar';
import { PopMenu, MenuItem } from '../setup/pop-menu';
import { HOUSEHOLD_TASKS_CHANGED_EVENT } from '@/hooks/use-overdue-task-count';
import { useWideLayout } from '@/lib/desktop-layout';
import { cn } from '@/lib/utils';
import { FirstSteps } from '@/components/first-steps';
import { EmptyState } from '@/components/ui/empty-state';
import { DropIn } from '@/components/ui/drop-in';
import { wasJustAdded } from '@homeup/core';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SkeletonPage } from "@/components/ui/skeleton";

// FLUX-60: Household tasks & reminders — generic recurring tasks + moving template
// FLUX-64: Mobile-first UX pass — overflow menus, pill filters, group-by, undo toasts
// FLUX-150: Legend-State local-first migration

export default function TasksPage() {
  const { group, groupMembers, memberProfiles, currentUserId, userSettings, loading: cacheLoading } = useDataCache();

  // A link opens the page on one to-do (?focus=<id>), read here to avoid a Suspense boundary.
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => {
    setFocusId(new URLSearchParams(window.location.search).get('focus'));
  }, []);

  // The list, its groups and everything a row or the sheet does: one hook with the phone (core use-tasks-page.ts).
  const page = useTasksPage({ group, currentUserId, groupMembers, memberProfiles, userSettings, focusId, exitMs: 0 });
  const { loaded, tasks, groups, row, filters, moving, sheet, openCount, overdueCount, doneCount } = page;
  const { countdown, outOfSyncCount } = moving;
  const searchOn = filters.searchOpen || !!filters.search;
  // Hearth §13.7 "Desktop shell": on a wide screen each group (Overdue, This
  // week, Upcoming, Later; or each person) is its own column, Later open.
  const wide = useWideLayout();
  const settings = useModuleSettingsSheet('household');

  // The nav's overdue badge counts again whenever the number of open to-dos changes.
  useEffect(() => {
    window.dispatchEvent(new Event(HOUSEHOLD_TASKS_CHANGED_EVENT));
  }, [openCount]);

  if (cacheLoading || !pageReady(loaded, tasks)) {
    return <SkeletonPage />;
  }

  if (!group) {
    return <div className="p-6 text-muted-foreground">No group selected</div>;
  }

  // H2: only Overdue is a status, and Completed is the good news; the other headings stay muted.
  const accentOf = (id: string) =>
    id === 'overdue' ? 'text-destructive' : id === 'done' ? 'text-success' : id === 'new' && filters.groupBy === 'person' ? 'text-primary' : 'text-muted-foreground';

  const renderGroup = ({ id, label, tasks: items, fold }: TaskListGroup) => {
    const title = (
      <>
        {label} <span className="text-muted-foreground">({items.length})</span>
      </>
    );
    return (
      <div key={id}>
        {fold && !wide ? (
          <button
            type="button"
            onClick={fold.toggle}
            aria-expanded={fold.open}
            className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
          >
            {fold.open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            {title}
          </button>
        ) : (
          <h2 className={cn('mb-2 text-xs font-semibold uppercase tracking-[0.1em]', accentOf(id))}>{title}</h2>
        )}
        {(!fold || fold.open || wide) && (
          <ListGroup>
            {items.map((task) => (
              <DropIn key={task.id} id={task.id} when={page.isNew(task.id) || wasJustAdded(task.id)}>
                <TaskRow
                  task={task}
                  focused={task.id === focusId}
                  groupMembers={groupMembers}
                  memberProfiles={memberProfiles}
                  currentUserId={currentUserId}
                  onToggleComplete={row.toggleDone}
                  edits={row}
                  onSnooze={row.snooze}
                  onEdit={row.edit}
                  onRequestDelete={row.remove}
                  checklistsById={row.checklistsById}
                  checklistItemsByChecklistId={row.checklistItemsByChecklistId}
                  waitingLabelOf={row.waitingLabelOf}
                />
              </DropIn>
            ))}
          </ListGroup>
        )}
      </div>
    );
  };

  return (
    <div className={cn('space-y-3 p-4 md:p-6 mx-auto', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl')}>
      {settings.sheet}
      <CommentLink kind="task" items={tasks} />
      {/* Row 1 — progress summary + actions. FLUX-193: no big "Add Task" button —
          add via the quick-add bar below or the "+" nav; refresh + generate live in
          the ⋯ overflow, search collapses to the icon. */}
      {/* Hearth v2 (Pulse, H1): the open count is the page's Hero lede. */}
      <PageHead
        value={openCount}
        label="open"
        caption={
          overdueCount > 0 || doneCount > 0 ? (
            <>
              {overdueCount > 0 && <span className="font-medium text-destructive">{overdueCount} overdue</span>}
              {overdueCount > 0 && doneCount > 0 && ' · '}
              {doneCount > 0 && `${doneCount} done`}
            </>
          ) : undefined
        }
        actions={
          <>
            {tasks.length > 0 && (
              <button
                onClick={() => filters.setSearchOpen((v) => !v)}
                aria-label="Search tasks"
                aria-pressed={searchOn}
                className={`flex items-center justify-center rounded-lg border p-2 transition-colors active:scale-95 ${
                  searchOn
                    ? 'border-primary/40 bg-primary/15 text-primary'
                    : 'border-border bg-muted text-muted-foreground hover:bg-accent'
                }`}
              >
                <Search className="h-4 w-4" />
              </button>
            )}
            {/* Overflow — occasional actions (refresh, generate) live here, not the primary row */}
            <PopMenu
              triggerClassName="flex items-center justify-center rounded-lg bg-muted border border-border p-2 text-muted-foreground hover:bg-accent transition-colors"
              triggerLabel="More actions"
              trigger={<MoreHorizontal className="h-4 w-4" />}
            >
              {(close) => (
                <>
                  <HelperMenuItem module="household" close={close} />
                  <MenuItem
                    icon={<RotateCw className="h-3.5 w-3.5" />}
                    onClick={() => {
                      close();
                      page.refresh();
                    }}
                  >
                    Refresh
                  </MenuItem>
                  {moving.active && (
                    <MenuItem
                      icon={<Sparkles className="h-3.5 w-3.5" />}
                      onClick={() => {
                        close();
                        moving.addJobs();
                      }}
                    >
                      {moving.busy === 'jobs' ? 'Generating…' : 'Generate moving tasks'}
                    </MenuItem>
                  )}
                  {settings.available && (
                    <MenuItem
                      icon={<SettingsIcon className="h-3.5 w-3.5" />}
                      onClick={() => {
                        close();
                        settings.open();
                      }}
                    >
                      {settings.label}
                    </MenuItem>
                  )}
                </>
              )}
            </PopMenu>
          </>
        }
      />

      {/* Countdown header (only when a move-in date is set + not dismissed) */}
      {countdown && (
        // Hearth v2 (H2): a neutral card with the Tasks tile; coral is for controls.
        <div className="flex items-center gap-3 rounded-3xl border border-border/60 bg-card px-4 py-3 shadow-[var(--card-shadow)]">
          <LeadingTile sectionId="household" Icon={CalendarClock} size="md" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-foreground">{countdown.label}</div>
            <div className="text-xs text-muted-foreground">{countdown.sub}</div>
          </div>
          <button
            onClick={moving.dismissCountdown}
            aria-label="Dismiss"
            className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Out-of-sync offer — move-in date changed since template tasks were generated */}
      {outOfSyncCount > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 flex-wrap">
          <div className="flex items-center gap-2 text-sm text-warning">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
            {outOfSyncCount} moving task{outOfSyncCount === 1 ? '' : 's'} {outOfSyncCount === 1 ? 'is' : 'are'} dated for a different move-in date.
          </div>
          <button
            onClick={moving.updateDates}
            disabled={moving.busy === 'dates'}
            className="rounded-lg bg-warning/20 border border-warning/40 px-3 py-1.5 text-sm font-medium text-warning hover:bg-warning/30 disabled:opacity-50 transition-colors"
          >
            {moving.busy === 'dates' ? 'Updating…' : 'Update dates'}
          </button>
        </div>
      )}

      {/* Search — revealed from the header search icon (or whenever a query is active) */}
      {tasks.length > 0 && searchOn && (
        <SectionSearchBar
          value={filters.search}
          onChange={filters.setSearch}
          placeholder="Search tasks…"
          className="max-w-none"
          autoFocus
        />
      )}

      {/* Filters + grouping */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* All / Mine / Private (Just me to-dos), then the grouping: the one
            shared tab switch, so it looks the same on every page. */}
        <SegmentedControl
          options={TASK_WHO_FILTERS.map((o) => ({ value: o.value, label: o.label }))}
          value={filters.who}
          onChange={filters.setWho}
          size="sm"
          ariaLabel="Whose to-dos"
          className="inline-flex p-0.5"
        />
        <SegmentedControl
          options={[
            { value: 'date' as const, label: 'Date', icon: <CalendarDays className="h-3.5 w-3.5" /> },
            { value: 'person' as const, label: 'Person', icon: <Users className="h-3.5 w-3.5" /> },
          ]}
          value={filters.groupBy}
          onChange={filters.setGroupBy}
          size="sm"
          ariaLabel="Group by"
          className="inline-flex p-0.5"
        />

        {/* Completed toggle chip */}
        <button
          onClick={filters.toggleDone}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors active:scale-[0.97] ${
            filters.showDone
              ? 'bg-success/15 text-success border-success/30'
              : 'bg-muted text-muted-foreground border-border hover:text-foreground'
          }`}
        >
          Completed
        </button>
      </div>

      {/* Quick-add */}
      <div className={cn(wide && 'max-w-2xl')}>
        {group?.id && <TaskQuickAdd groupId={group.id} onAdd={page.add} placeholder="Add a to-do" />}
      </div>

      {/* Sections */}
      {page.visible.length === 0 ? (
        tasks.length > 0 ? (
          <p className="px-1 py-8 text-center text-sm text-muted-foreground">No tasks match the current filters.</p>
        ) : (
          <EmptyState icon={ListChecks} title="Nothing to do yet" description="Jobs for the house land here, with who is on them and when they are due. Type one in the box above.">
            <FirstSteps
              moduleId="household"
              add={moving.active ? { label: moving.busy === 'jobs' ? 'Generating…' : 'Add the moving-in jobs', meta: 'A starter list for your move', icon: Sparkles, onClick: moving.addJobs, disabled: moving.busy === 'jobs' } : undefined}
            />
          </EmptyState>
        )
      ) : (
        <div className={wide ? 'grid grid-cols-2 items-start gap-5 xl:grid-cols-3' : 'space-y-5'}>{groups.map(renderGroup)}</div>
      )}

      {/* Modal */}
      <HouseholdTaskModal
        key={sheet.key}
        isOpen={sheet.open}
        task={sheet.task}
        groupId={group.id}
        onClose={sheet.onClose}
        onSave={sheet.onSave}
        onDelete={sheet.onDelete}
      />
    </div>
  );
}
