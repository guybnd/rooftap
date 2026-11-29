// Insurance: a year of premiums by month (core renewalRibbon). Bars are
// neutral ink (H2: section hues stay in tiles and the glow); the next
// renewal's month is the darkest. Monthly premiums are the same every month,
// so they are in the caption, not the bars.
// Web twin: apps/web/src/app/insurance/year-ribbon.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Text, cn } from '@homeup/ui';
import { formatMoney, type InsuranceApi } from '@homeup/core';

export function YearRibbon({ api }: { api: InsuranceApi }) {
  const { months, peakCents } = api.ribbon;
  return (
    <View className="rounded-2xl bg-card p-4" accessibilityLabel="Premiums over the next year">
      <Text className="font-heading text-base font-semibold tabular-nums text-foreground">{formatMoney(api.yearTotalCents)} a year</Text>
      <Text className="text-caption text-muted-foreground">{api.ribbonCaption}</Text>
      <View className="mt-3 flex-row items-end gap-1">
        {months.map((m) => {
          const h = m.cents && peakCents ? Math.max(8, Math.round((m.cents / peakCents) * 36)) : 4;
          return (
            <View key={m.month} className="flex-1 items-center gap-1" accessible accessibilityLabel={m.cents ? `${m.month}: ${formatMoney(m.cents)}` : `${m.month}: nothing due`}>
              <View className={cn('w-full rounded-[3px]', m.next ? 'bg-foreground' : m.cents ? 'bg-foreground/45' : 'bg-muted')} style={{ height: h }} />
              <Text className={cn('text-[10px] text-muted-foreground', m.next && 'font-semibold text-foreground')}>{m.initial}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
