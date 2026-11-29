'use client';

// Insurance: a year of premiums by month (core renewalRibbon). Bars are
// neutral ink (H2: section hues stay in tiles and the glow); the next
// renewal's month is the darkest. Monthly premiums are the same every month,
// so they are in the caption, not the bars.
// Native twin: apps/mobile/src/features/insurance/year-ribbon.tsx.
import { formatMoney, type InsuranceApi } from '@homeup/core';
import { cn } from '@/lib/utils';

export function YearRibbon({ api }: { api: InsuranceApi }) {
  const { months, peakCents } = api.ribbon;
  return (
    <section className="rounded-2xl bg-card p-4" aria-label="Premiums over the next year">
      <p className="font-heading text-base font-semibold tabular-nums">{formatMoney(api.yearTotalCents)} a year</p>
      <p className="text-sm text-muted-foreground">{api.ribbonCaption}</p>
      <div className="mt-3 grid grid-cols-12 items-end gap-1" role="list">
        {months.map((m) => {
          const h = m.cents && peakCents ? Math.max(8, Math.round((m.cents / peakCents) * 36)) : 4;
          return (
            <div key={m.month} role="listitem" className="flex flex-col items-center gap-1" aria-label={m.cents ? `${m.month}: ${formatMoney(m.cents)}` : `${m.month}: nothing due`}>
              <span
                className={cn('w-full rounded-[3px]', m.next ? 'bg-foreground' : m.cents ? 'bg-foreground/45' : 'bg-muted')}
                style={{ height: h }}
              />
              <span className={cn('text-[10px] text-muted-foreground', m.next && 'font-semibold text-foreground')}>{m.initial}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
