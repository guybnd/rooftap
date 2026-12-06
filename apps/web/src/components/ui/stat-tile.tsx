// A dashboard's headline number (Insurance, Costs, Rewards): a small label,
// the number in tabular figures, an optional unit beside it and one muted
// caption under it. Status hues colour only the number (Hearth H2).
// Phone twin: packages/ui/src/components/stat-tile.tsx.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function StatTile({
  label,
  value,
  sub,
  caption,
  tone,
  className,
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
}) {
  return (
    <div data-slot="stat-tile" className={cn('min-w-0 rounded-2xl bg-card px-4 py-3 shadow-[var(--card-shadow)]', className)}>
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className={cn('truncate font-heading text-xl font-semibold tabular-nums', tone === 'up' && 'text-warning', tone === 'down' && 'text-success')}>
        {value}
        {sub && <span className="ml-1 text-xs font-medium text-muted-foreground">{sub}</span>}
      </p>
      {caption && <p className="line-clamp-2 text-xs text-muted-foreground">{caption}</p>}
      {children}
    </div>
  );
}
