// Costs as an analyst desk (Guy's pick 2026-12-04, option A): four headline
// numbers under the Hero, and a change chip on each category. The numbers come
// from core cost-dashboard.ts. Status hues colour only small numbers.
// Web twin: apps/web/src/app/costs/cost-desk.tsx.
import * as React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Text, cn, StatTile, useThemeMaterial, usePopInk } from '@homeup/ui';
import { changeLabel, costCategoryLabel, formatMoney, type CostKpis, POP_GOOD_FILL, POP_UP_FILL } from '@homeup/core';

const TABULAR = { fontVariant: ['tabular-nums' as const] };

/** A small trend line, oldest to newest; the last point is marked. */
export function Spark({ values, color }: { values: number[]; color: string }) {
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
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <Polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      <Circle cx={lx} cy={ly} r={2.2} fill={color} />
    </Svg>
  );
}

/** "+18%" in a small chip: amber when up, green when down. */
export function ChangeChip({ percent }: { percent: number }) {
  const { pop } = useThemeMaterial();
  const ink = usePopInk();
  if (percent === 0) return null;
  // Pop: a small sticker, lemon when up and mint when down, inked text.
  return (
    <View
      className={cn('rounded-md px-1.5', percent > 0 ? 'bg-warning/15' : 'bg-success/15')}
      style={pop ? { borderWidth: 2, borderColor: ink, borderRadius: 999, paddingHorizontal: 7, backgroundColor: percent > 0 ? POP_UP_FILL : POP_GOOD_FILL } : undefined}
    >
      <Text className={cn('text-[11px] font-semibold', percent > 0 ? 'text-warning' : 'text-success')} style={pop ? [TABULAR, { color: ink, fontWeight: '800' }] : TABULAR}>
        {changeLabel(percent)}
      </Text>
    </View>
  );
}


export function CostKpiGrid({ kpis, current }: { kpis: CostKpis; current: boolean }) {
  const { forecastCents, usualCents, bills, billsCents, mover, subscriptionsYearCents, subscriptions } = kpis;
  return (
    // A tile with nothing to say (None, $0, 0) is left out; the rest wrap two to a row.
    <View className="flex-row flex-wrap gap-2.5">
      <StatTile label="Usual month" value={usualCents == null ? 'Not yet' : formatMoney(usualCents)} caption={usualCents == null ? 'after 3 full months' : `${formatMoney(forecastCents)} with what's to come`} />
      {subscriptions > 0 && <StatTile label="Subscriptions" value={formatMoney(subscriptionsYearCents)} caption={`a year for ${subscriptions}`} />}
      {current && bills.length > 0 && (
        <StatTile label="Bills, 14 days" value={formatMoney(billsCents)} caption={`${bills.length === 1 ? '1 bill' : `${bills.length} bills`} · ${bills[0].item.name} first`} />
      )}
      {mover && <StatTile label="Biggest mover" value={costCategoryLabel(mover.category)} caption={`${changeLabel(mover.percent)} on usual`} />}
    </View>
  );
}
