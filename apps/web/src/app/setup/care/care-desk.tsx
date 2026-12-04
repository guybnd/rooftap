'use client';

// Home care as gear that wears down (Guy's pick 2026-12-04, option B): three
// headline numbers from the done log, a year of upkeep one cell a week, and a
// wear bar on each job. The maths is core care-dashboard.ts. Bars are neutral
// ink; only "soon" and "overdue" take a status hue (Hearth H2).
// Phone twin: apps/mobile/src/features/setup/care-desk.tsx.
import { monthShort, type CareKpis, type CareWear } from '@homeup/core';
import { StatTile } from '@/components/ui/stat-tile';
import { cn } from '@/lib/utils';

const WEAR_FILL = { ok: 'bg-foreground/55', soon: 'bg-warning', overdue: 'bg-destructive' } as const;

/** A thin bar: how far a job is through its interval. */
export function WearBar({ wear, className }: { wear: CareWear; className?: string }) {
  return (
    <span
      role="meter"
      aria-label="Wear"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(wear.worn * 100)}
      className={cn('relative block h-[3px] w-full max-w-40 overflow-hidden rounded-full bg-foreground/10', className)}
    >
      <span className={cn('absolute inset-y-0 left-0 rounded-full', WEAR_FILL[wear.tone])} style={{ width: `${Math.max(4, wear.worn * 100)}%` }} />
    </span>
  );
}

export function CareKpiStrip({ kpis, nameOf }: { kpis: CareKpis; nameOf: (id: string | null) => string }) {
  const { onTimePercent, doneThisYear, doneBy, streak } = kpis;
  const by = doneBy
    .filter((d) => d.by)
    .slice(0, 3)
    .map((d) => `${nameOf(d.by)} ${d.count}`)
    .join(' · ');
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      <StatTile label="Kept on time" value={onTimePercent == null ? 'Not yet' : `${onTimePercent}%`} caption={onTimePercent == null ? 'once jobs are done' : 'last 12 months'} />
      <StatTile label="Done this year" value={String(doneThisYear)} caption={by || 'last 12 months'} />
      <StatTile className="col-span-2 sm:col-span-1" label="On time in a row" value={String(streak)} caption={streak === 1 ? 'job' : 'jobs'} />
    </div>
  );
}

/** A year of upkeep: one cell a week, darker when more got done. */
export function CareYearStrip({ weeks, from }: { weeks: number[]; from: string }) {
  const most = Math.max(1, ...weeks);
  const [y, m] = from.split('-').map(Number);
  return (
    <section className="space-y-1.5">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">A year of upkeep</h2>
      <div className="rounded-2xl bg-card px-4 py-3 shadow-[var(--card-shadow)]">
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: 'repeat(52, minmax(0, 1fr))' }} role="img" aria-label={`${weeks.reduce((a, b) => a + b, 0)} jobs done in the last 52 weeks`}>
          {weeks.map((n, i) => (
            <span key={i} className="block h-3.5 rounded-[3px] bg-foreground" style={{ opacity: n === 0 ? 0.08 : 0.25 + (0.65 * n) / most }} />
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
          <span>
            {monthShort(m)} {y}
          </span>
          <span>jobs done each week</span>
          <span>now</span>
        </div>
      </div>
    </section>
  );
}
