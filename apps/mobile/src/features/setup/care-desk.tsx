// Home care as gear that wears down (Guy's pick 2026-12-04, option B): three
// headline numbers from the done log, a year of upkeep one cell a week, and a
// wear bar on each job. The maths is core care-dashboard.ts. Bars are neutral
// ink; only "soon" and "overdue" take a status hue (Hearth H2).
// Web twin: apps/web/src/app/setup/care/care-desk.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { StatTile, Text, cn, MeterTrack, CardBox } from '@homeup/ui';
import { monthShort, type CareKpis, type CareWear } from '@homeup/core';

const WEAR_FILL = { ok: 'bg-foreground/55', soon: 'bg-warning', overdue: 'bg-destructive' } as const;

/** A thin bar: how far a job is through its interval. */
export function WearBar({ wear, className }: { wear: CareWear; className?: string }) {
  return (
    <MeterTrack
      accessibilityRole="progressbar"
      accessibilityLabel="Wear"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(wear.worn * 100) }}
      className={cn('h-[3px] w-full max-w-40 overflow-hidden rounded-full bg-foreground/10', className)}
    >
      <View className={cn('h-full rounded-full', WEAR_FILL[wear.tone])} style={{ width: `${Math.max(4, wear.worn * 100)}%` }} />
    </MeterTrack>
  );
}

export function CareKpiGrid({ kpis, nameOf }: { kpis: CareKpis; nameOf: (id: string | null) => string }) {
  const { onTimePercent, doneThisYear, doneBy, streak } = kpis;
  const by = doneBy
    .filter((d) => d.by)
    .slice(0, 2)
    .map((d) => `${nameOf(d.by)} ${d.count}`)
    .join(' · ');
  return (
    <View className="flex-row flex-wrap gap-2.5">
      <StatTile label="Kept on time" value={onTimePercent == null ? 'Not yet' : `${onTimePercent}%`} caption={onTimePercent == null ? 'once jobs are done' : 'last 12 months'} />
      <StatTile label="Done this year" value={String(doneThisYear)} caption={by || 'last 12 months'} />
      <StatTile className="min-w-full" label="On time in a row" value={String(streak)} caption={streak === 1 ? 'job' : 'jobs'} />
    </View>
  );
}

/** A year of upkeep: one cell a week, darker when more got done. */
export function CareYearStrip({ weeks, from }: { weeks: number[]; from: string }) {
  const most = Math.max(1, ...weeks);
  const [y, m] = from.split('-').map(Number);
  return (
    <View className="gap-1.5">
      <Text className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">A year of upkeep</Text>
      <CardBox className="rounded-2xl bg-card px-4 py-3">
        <View className="flex-row gap-px" accessibilityLabel={`${weeks.reduce((a, b) => a + b, 0)} jobs done in the last 52 weeks`}>
          {weeks.map((n, i) => (
            <View key={i} className="h-3.5 flex-1 rounded-[2px] bg-foreground" style={{ opacity: n === 0 ? 0.08 : 0.25 + (0.65 * n) / most }} />
          ))}
        </View>
        <View className="mt-1.5 flex-row justify-between">
          <Text className="text-[11px] text-muted-foreground">
            {monthShort(m)} {y}
          </Text>
          <Text className="text-[11px] text-muted-foreground">jobs done each week</Text>
          <Text className="text-[11px] text-muted-foreground">now</Text>
        </View>
      </CardBox>
    </View>
  );
}
