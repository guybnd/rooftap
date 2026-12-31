// A thin bar: how far something that comes round is through its interval
// (core repeatWear). Home care's jobs and Health's checks. With a `hue` it is
// as wide as its row and filled in the colour of the item's tile.
// Web twin: apps/web/src/components/ui/wear-bar.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { popTile, WEAR_FILL_CLASS, type WearBarProps } from '@homeup/core';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';
import { MeterTrack } from './meter-track';

export function WearBar({ wear, className, hue, heightPx, label = 'Wear' }: WearBarProps) {
  const { pop, look } = useThemeMaterial();
  return (
    <MeterTrack
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(wear.worn * 100) }}
      heightPx={heightPx}
      className={cn('h-[3px] w-full overflow-hidden rounded-full bg-foreground/10', !hue && 'max-w-40', className)}
    >
      <View
        className={cn('h-full', !(hue && pop) && 'rounded-full', WEAR_FILL_CLASS[wear.tone])}
        style={[{ width: `${Math.max(4, wear.worn * 100)}%` }, hue && pop ? { backgroundColor: popTile(hue, look).tile } : null]}
      />
    </MeterTrack>
  );
}
