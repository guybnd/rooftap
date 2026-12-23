'use client';

// Costs as an analyst desk (Guy's pick 2026-12-04, option A): four headline
// numbers under the Hero, and a trend line on each category. The numbers come
// from core cost-dashboard.ts. Charts are neutral ink (Hearth H2); status hues
// colour only small numbers.
// Phone twin: apps/mobile/src/features/costs/cost-desk.tsx.
import type { ReactNode } from 'react';
import { changeLabel, costCategoryLabel, formatMoney, type CostKpis } from '@homeup/core';
import { cn } from '@/lib/utils';
import { StatTile } from '@/components/ui/stat-tile';


/** A small trend line, oldest to newest; the last point is marked. */
export function Spark({ values, className, tone }: { values: number[]; className?: string; tone?: 'up' | 'down' }) {
  if (values.length < 2) return null;
  const w = 96;
  const h = 20;
  const min = Math.min(...values);
  // A flat line says nothing: no change, no chart.
  if (Math.max(...values) === min) return null;
  const span = Math.max(...values) - min || 1;
  const pts = values.map((v, i) => [2 + (i * (w - 4)) / (values.length - 1), h - 3 - ((v - min) / span) * (h - 6)] as const);
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden className={cn(tone === 'up' ? 'text-warning' : tone === 'down' ? 'text-success' : 'text-foreground/70', className)}>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r={2.2} fill="currentColor" />
    </svg>
  );
}

/** "+18%" in a small chip: amber when up, green when down. */
export function ChangeChip({ percent }: { percent: number }) {
  if (percent === 0) return null;
  return <span className={cn('rounded-md px-1.5 text-[11px] font-semibold tabular-nums', percent > 0 ? 'bg-warning/15 text-warning' : 'bg-success/15 text-success')}>{changeLabel(percent)}</span>;
}

// A tile with nothing to say (None, $0, 0) is left out, not shown empty.
export function CostKpiStrip({ kpis, current }: { kpis: CostKpis; current: boolean }) {
  const { forecastCents, usualCents, usualSeries, bills, billsCents, mover, subscriptionsYearCents, subscriptions } = kpis;
  return (
    // Four across only where the strip itself has the room: beside the
    // categories a quarter of it cuts "Insurance" short.
    <div className="@container">
      <div className="grid grid-cols-2 gap-3 @[52rem]:grid-cols-4">
        <StatTile label="Usual month" value={usualCents == null ? 'Not yet' : formatMoney(usualCents)} caption={usualCents == null ? 'after 3 full months' : `${formatMoney(forecastCents)} with what's to come`}>
          {usualSeries.length > 2 && <Spark values={usualSeries} className="mt-1" />}
        </StatTile>
        {current && bills.length > 0 && (
          <StatTile label="Bills, next 14 days" value={formatMoney(billsCents)} caption={`${bills.length === 1 ? '1 bill' : `${bills.length} bills`} · ${bills[0].item.name} first`} />
        )}
        {mover && (
          <StatTile label="Biggest mover" value={costCategoryLabel(mover.category)} caption={`${changeLabel(mover.percent)} on usual`}>
            <Spark values={mover.series} tone={mover.percent > 0 ? 'up' : 'down'} className="mt-1" />
          </StatTile>
        )}
        {subscriptions > 0 && <StatTile label="Subscriptions" value={formatMoney(subscriptionsYearCents)} caption={`a year for ${subscriptions}`} />}
      </div>
    </div>
  );
}
