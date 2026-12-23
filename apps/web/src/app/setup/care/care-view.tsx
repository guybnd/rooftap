'use client';

// Home care (module `home-care`): Home Setup's Care view. A job list in due
// order, by season or by room; jobs are only ever added from the picker or
// by hand, and each one's schedule and reminder can be changed or switched
// off. Mobile twin: apps/mobile/src/features/setup/care-view.tsx.

import { type ReactNode } from 'react';
import { ChevronDown, LayoutDashboard, MoreHorizontal, Plus, Sparkles, Wrench } from "@/components/ui/icons";
import {
  CARE_PANELS,
  careWear,
  useSavedScreenPanels,
  useCarePage,
  careJobFacts,
  careOffFacts,
  CARE_SNOOZE_OPTIONS,
  careDue,
  seasonLabel,
  type CareJob,
  type GroupMember,
  type MemberProfiles,
  CARE_MODES,
} from '@homeup/core';
import { PageHead } from '@/components/ui/page-head';
import { SegmentMeter } from '@/components/ui/hero-lede';
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { LeadingTile } from '@/components/ui/leading-tile';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { cn } from '@/lib/utils';
import { PopMenu, MenuItem, MenuLabel } from '../pop-menu';
import { CareJobSheet } from './care-job-sheet';
import { CarePickerList, CarePickerSheet } from './care-picker';
import { CareKpiStrip, CareYearStrip, WearBar } from './care-desk';
import { PanelsSheet } from '@/components/panels-sheet';
import { useDataCache } from '@/lib/data-cache';
import { useSettingsApp } from "@/lib/use-save-settings";

const DUE_TONE = { overdue: 'text-destructive', soon: 'text-warning', later: '' } as const;

const HEAD_BUTTON =
  'flex h-11 sm:h-9 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium transition-colors';

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{children}</h2>;
}

export function CareView({
  groupId,
  currentUserId,
  region,
  groupMembers,
  memberProfiles,
  setupRooms,
  above,
}: {
  groupId: string | undefined;
  currentUserId: string | null;
  region: string | null | undefined;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  setupRooms: string[];
  /** The switch over the page's head. */
  above?: ReactNode;
}) {
  const page = useCarePage({ groupId, currentUserId, region, memberProfiles, setupRooms });
  const { care, jobs, southern, today, mode, setMode, overview, due, seasons, rooms, starter } = page;
  const { userSettings } = useDataCache();
  const { panels, sheet: panelsSheet, choose: choosePanels } = useSavedScreenPanels('care', CARE_PANELS, userSettings?.screen_panels, useSettingsApp());
  const { open: jobOpen, ...jobSheet } = page.jobSheet;

  const sheets = (
    <>
      <CareJobSheet isOpen={jobOpen} groupMembers={groupMembers} memberProfiles={memberProfiles} {...jobSheet} />
      <CarePickerSheet
        isOpen={page.suggestions.open}
        jobs={jobs}
        region={region}
        southern={southern}
        onClose={() => page.suggestions.setOpen(false)}
        onAdd={(p, h) => care.addSuggestions(p, h)}
      />
    </>
  );

  if (!page.loaded) {
    return (
      <>
        {above}
        <div className="h-40" aria-busy="true" />
      </>
    );
  }

  if (page.firstRun) {
    return (
      <div className="space-y-5">
        {above}
        <div className="space-y-1.5">
          <h1 className="font-heading text-2xl font-bold text-foreground">What does your home need?</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            Tick the jobs you want reminders for. Each one starts at a relaxed pace, and you can change how often, who does it,
            or switch it off later. Nothing is added unless you pick it.
          </p>
        </div>
        <CarePickerList picker={starter.picker} southern={southern} />
        <div className="sticky bottom-20 z-10 -mx-2 flex gap-2 rounded-2xl bg-background/90 p-2 backdrop-blur md:bottom-2">
          <button
            type="button"
            onClick={page.add}
            className={`${HEAD_BUTTON} flex-1 border-border bg-secondary px-4 text-secondary-foreground hover:bg-accent`}
          >
            Add your own
          </button>
          <button
            type="button"
            disabled={!starter.canAdd}
            onClick={starter.add}
            className={`${HEAD_BUTTON} flex-1 border-transparent bg-primary px-4 text-primary-foreground hover:bg-primary/80 disabled:opacity-50`}
          >
            {starter.label}
          </button>
        </div>
        {sheets}
      </div>
    );
  }

  const row = (job: CareJob) => (
    <CareRow
      key={job.id}
      job={job}
      today={today}
      southern={southern}
      showRoom={mode !== 'rooms'}
      onOpen={() => page.open(job)}
      onDone={() => page.finish(job)}
      onSkip={() => care.skip(job.id)}
      onSnooze={(days) => care.snooze(job.id, days)}
      onPause={() => care.setState(job.id, 'paused')}
      onHide={() => care.setState(job.id, 'hidden')}
    />
  );

  const caption = [
    overview.overdue > 0 ? <span key="o" className="text-destructive">{overview.overdue} overdue</span> : null,
    `${overview.active} on the schedule`,
  ].filter(Boolean);

  return (
    <div className="space-y-5">
      <PageHead
        above={above}
        value={overview.dueThisMonth}
        label="due this month"
        caption={
          <>
            {caption.map((c, i) => (
              <span key={i}>
                {i > 0 && ' · '}
                {c}
              </span>
            ))}
          </>
        }
        actions={
          <>
            <button
              type="button"
              onClick={choosePanels}
              aria-label="Choose panels"
              className="inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground sm:size-9"
            >
              <LayoutDashboard className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={page.suggest}
              className={`${HEAD_BUTTON} border-border bg-secondary px-3.5 text-secondary-foreground hover:bg-accent`}
            >
              <Sparkles className="h-4 w-4" />
              Suggestions
            </button>
            <button
              type="button"
              onClick={page.add}
              className={`${HEAD_BUTTON} border-transparent bg-primary px-4 text-primary-foreground hover:bg-primary/80`}
            >
              <Plus className="h-4 w-4" />
              Add job
            </button>
          </>
        }
      />

      {panels.arranged
        .filter((p) => p.shown)
        .map((panel) =>
          panel.id === 'kpis' ? (
            <CareKpiStrip key="kpis" kpis={page.kpis} nameOf={page.nameOf} />
          ) : panel.id === 'year' ? (
            <CareYearStrip key="year" weeks={page.year.weeks} from={page.year.from} />
          ) : (
            <div key="jobs" className="space-y-5">
            <SegmentedControl options={CARE_MODES} value={mode} onChange={setMode} size="sm" ariaLabel="Show jobs" className="w-full sm:w-auto" />

            {overview.active === 0 && (
              <p className="rounded-3xl bg-card px-4 py-3 text-sm text-muted-foreground">
                Nothing is scheduled. Add a job, or bring one back from the paused list.
              </p>
            )}

            {mode === 'due' && (
              <div className="space-y-4">
                {due.soon.length > 0 && (
                  <div className="space-y-2">
                    <SectionLabel>Next 30 days</SectionLabel>
                    <ListGroup>{due.soon.map(row)}</ListGroup>
                  </div>
                )}
                {due.later.length > 0 && (
                  <div className="space-y-2">
                    <SectionLabel>Later</SectionLabel>
                    <ListGroup>{due.later.map(row)}</ListGroup>
                  </div>
                )}
              </div>
            )}

            {mode === 'seasons' && (
              <div className="space-y-4">
                {seasons.map((s) => (
                  <div key={s.from} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2 px-1">
                      <h2 className="font-heading text-base font-semibold text-foreground">
                        {seasonLabel(s.season)}
                        {s.current ? ', now' : ''}
                      </h2>
                      <span className="text-xs text-muted-foreground">
                        {s.months}
                        {s.total > 0 ? ` · ${s.done} of ${s.total} done` : ''}
                      </span>
                    </div>
                    {s.total > 0 && <SegmentMeter done={s.done} total={s.total} className="px-1" />}
                    {s.jobs.length > 0 ? (
                      <ListGroup>{s.jobs.map(row)}</ListGroup>
                    ) : (
                      <p className="px-1 text-sm text-muted-foreground">Nothing due.</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {mode === 'rooms' && (
              <div className="space-y-4">
                {rooms.map((r) => (
                  <div key={r.room} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2 px-1">
                      <h2 className="font-heading text-base font-semibold text-foreground">{r.room}</h2>
                      <span className="text-xs text-muted-foreground">
                        {r.overdue > 0 ? (
                          <span className="text-destructive">{r.overdue} overdue</span>
                        ) : (
                          `${r.jobs.length} ${r.jobs.length === 1 ? 'job' : 'jobs'}`
                        )}
                      </span>
                    </div>
                    <ListGroup>{r.jobs.map(row)}</ListGroup>
                  </div>
                ))}
              </div>
            )}
            </div>
          ),
        )}

      {page.offLists.map((l) => (
        <OffList
          key={l.key}
          title={l.title}
          hint={l.hint}
          open={l.open}
          onToggle={l.toggle}
          jobs={l.jobs}
          southern={southern}
          today={today}
          actionLabel={l.actionLabel}
          onAction={l.act}
          onOpen={page.open}
        />
      ))}

      {sheets}
      <PanelsSheet {...panelsSheet} />
    </div>
  );
}

function CareRow({
  job,
  today,
  southern,
  showRoom,
  onOpen,
  onDone,
  onSkip,
  onSnooze,
  onPause,
  onHide,
}: {
  job: CareJob;
  today: string;
  southern: boolean;
  showRoom: boolean;
  onOpen: () => void;
  onDone: () => void;
  onSkip: () => void;
  onSnooze: (days: number) => void;
  onPause: () => void;
  onHide: () => void;
}) {
  const when = careDue(job, today);
  const wear = careWear(job, today);
  return (
    <ListItem
      data-focus-id={job.id}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen();
      }}
      className="cursor-pointer"
    >
      <ListItemLeading>
        <LeadingTile sectionId="setup" Icon={Wrench} size="sm" />
      </ListItemLeading>
      <ListItemContent>
        <ListItemTitle>{job.title}</ListItemTitle>
        <ListItemMeta>
          <span className="min-w-0 truncate">
            {when && <span className={cn('font-medium', DUE_TONE[when.tone])}>{when.text}</span>}
            {when && ' · '}
            {careJobFacts(job, southern, showRoom)}
          </span>
        </ListItemMeta>
        {wear && <WearBar wear={wear} className="mt-1.5" />}
      </ListItemContent>
      <ListItemTrailing onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-primary hover:bg-primary/10"
        >
          Done
        </button>
        <PopMenu
          align="right"
          width="w-56"
          mobileSheet
          triggerLabel={`More for ${job.title}`}
          triggerClassName="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          trigger={<MoreHorizontal className="size-4" />}
        >
          {(close) => (
            <>
              <MenuLabel>{job.title}</MenuLabel>
              <MenuItem onClick={() => { onSkip(); close(); }}>Skip this time</MenuItem>
              {CARE_SNOOZE_OPTIONS.map((o) => (
                <MenuItem key={o.days} onClick={() => { onSnooze(o.days); close(); }}>
                  Push back {o.label.toLowerCase()}
                </MenuItem>
              ))}
              <MenuItem onClick={() => { onOpen(); close(); }}>Change schedule</MenuItem>
              <MenuItem onClick={() => { onPause(); close(); }}>Pause</MenuItem>
              <MenuItem onClick={() => { onHide(); close(); }}>We don&apos;t have this</MenuItem>
            </>
          )}
        </PopMenu>
      </ListItemTrailing>
    </ListItem>
  );
}

function OffList({
  title,
  hint,
  open,
  onToggle,
  jobs,
  southern,
  today,
  actionLabel,
  onAction,
  onOpen,
}: {
  today: string;
  title: string;
  hint?: string;
  open: boolean;
  onToggle: () => void;
  jobs: CareJob[];
  southern: boolean;
  actionLabel: string;
  onAction: (job: CareJob) => void;
  onOpen: (job: CareJob) => void;
}) {
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
      >
        {title} <span className="tabular-nums">({jobs.length})</span>
        <ChevronDown className={cn('ml-auto size-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <>
          {hint && <p className="px-1 text-xs text-muted-foreground">{hint}</p>}
          <ListGroup>
            {jobs.map((j) => (
              <ListItem key={j.id} role="button" tabIndex={0} onClick={() => onOpen(j)} className="cursor-pointer">
                <ListItemContent>
                  <ListItemTitle className="text-muted-foreground">{j.title}</ListItemTitle>
                  <ListItemMeta>
                    <span className="min-w-0 truncate">{careOffFacts(j, southern, today)}</span>
                  </ListItemMeta>
                </ListItemContent>
                <ListItemTrailing onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => onAction(j)}
                    className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-primary hover:bg-primary/10"
                  >
                    {actionLabel}
                  </button>
                </ListItemTrailing>
              </ListItem>
            ))}
          </ListGroup>
        </>
      )}
    </div>
  );
}
