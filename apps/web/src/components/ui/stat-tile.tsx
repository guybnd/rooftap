// A dashboard's headline number (Insurance, Costs, Rewards): a small label,
// the number in tabular figures, an optional unit beside it and one muted
// caption under it. Status hues colour only the number (Hearth H2).
// Phone twin: packages/ui/src/components/stat-tile.tsx.
import type { CSSProperties, ReactNode } from 'react';
import { STAT_TONE_CLASS } from '@homeup/core';
import { cn } from '@/lib/utils';

export function StatTile({
  label,
  value,
  sub,
  caption,
  tone,
  className,
  fill,
  children,
}: {
  label: string;
  value: string;
  /** A unit set small beside the value ("a month"). */
  sub?: string | null;
  caption?: ReactNode;
  tone?: 'up' | 'down';
  className?: string;
  /** A spark or meter under the caption. */
  children?: ReactNode;
  /** Pop only: a soft fill for the tile, lettered in ink (Occasions, Guy's pick Dec 7). */
  fill?: string;
}) {
  return (
    <div
      data-slot="stat-tile"
      data-fill={fill ? '' : undefined}
      style={fill ? ({ '--tile-fill': fill } as CSSProperties) : undefined}
      className={cn('min-w-0 rounded-2xl bg-card px-4 py-3 shadow-[var(--card-shadow)]', className)}
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('truncate font-heading text-xl font-semibold tabular-nums', tone && STAT_TONE_CLASS[tone])}>
        {value}
        {sub && <span className="ml-1 text-xs font-medium text-muted-foreground">{sub}</span>}
      </p>
      {caption && <p className="line-clamp-2 text-xs text-muted-foreground">{caption}</p>}
      {children}
    </div>
  );
}
