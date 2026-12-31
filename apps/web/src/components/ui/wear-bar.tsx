// A thin bar: how far something that comes round is through its interval
// (core repeatWear). Home care's jobs and Health's checks. With a `hue` it is
// as wide as its row and filled in the colour of the item's tile.
// Phone twin: WearBar in @homeup/ui.
import type { CSSProperties } from 'react';
import { WEAR_FILL_CLASS, type WearBarProps } from '@homeup/core';
import { cn } from '@/lib/utils';

export function WearBar({ wear, className, hue, heightPx = 10, label = 'Wear' }: WearBarProps) {
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(wear.worn * 100)}
      data-slot="wear-bar"
      data-hue={hue}
      className={cn('relative block h-[3px] w-full overflow-hidden rounded-full bg-foreground/10', !hue && 'max-w-40', className)}
      style={{ '--wear-h': `${heightPx}px` } as CSSProperties}
    >
      <span className={cn('absolute inset-y-0 left-0 rounded-full', WEAR_FILL_CLASS[wear.tone])} style={{ width: `${Math.max(4, wear.worn * 100)}%` }} />
    </span>
  );
}
