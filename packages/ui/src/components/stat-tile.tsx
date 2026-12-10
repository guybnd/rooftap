// A dashboard's headline number (Insurance, Costs, Rewards): a small label,
// the number in tabular figures, an optional unit under it and one muted
// caption. Status hues colour only the number (Hearth H2). Two to a row by
// default. Web twin: apps/web/src/components/ui/stat-tile.tsx.
import * as React from 'react';
import { cn } from '../lib/cn';
import { Text } from './text';
import { ArriveView } from './arrive';
import { SKETCH_MONEY_FACE, useSketchSmall, usePopPage } from '../theme/sketch';
import { useThemeMaterial } from '../theme/theme-provider';
import { PopOnBlock } from '../theme/pop-ink';
import { isMoneyText } from '@homeup/core';

const TABULAR = { fontVariant: ['tabular-nums' as const] };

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
  /** A unit or second figure set small under the value. */
  sub?: string | null;
  caption?: string | null;
  tone?: 'up' | 'down';
  className?: string;
  /** A spark or meter under the caption. */
  children?: React.ReactNode;
  /** Pop only: a soft fill for the tile (Occasions, Guy's pick Dec 7). Ink text on it. */
  fill?: string;
}) {
  // A stat is read, not tapped: under Pop it lies flat (no drop).
  const flat = useSketchSmall(false);
  const pop = useThemeMaterial().pop;
  const night = usePopPage().night;
  const filled = Boolean(pop && fill && flat);
  const sketch = filled ? { ...flat, backgroundColor: fill } : flat;
  return (
    <PopOnBlock on={filled} ink={night ? 'night' : 'day'}>
    {/* A block of its page, so a dashboard's tiles move with the page's arrive (HOUP-783). */}
    <ArriveView className={cn('min-w-[46%] flex-1 rounded-2xl bg-card px-3.5 py-3', className)} style={sketch}>
      <Text numberOfLines={1} className="text-xs text-muted-foreground">
        {label}
      </Text>
      <Text numberOfLines={1} className={cn('font-heading text-xl font-semibold', tone === 'up' ? 'text-warning' : tone === 'down' ? 'text-success' : 'text-foreground')} style={sketch && isMoneyText(value) ? [TABULAR, SKETCH_MONEY_FACE] : TABULAR}>
        {value}
      </Text>
      {sub ? (
        <Text className="text-xs text-muted-foreground" style={TABULAR}>
          {sub}
        </Text>
      ) : null}
      {caption ? (
        <Text numberOfLines={2} className="text-xs text-muted-foreground">
          {caption}
        </Text>
      ) : null}
      {children}
    </ArriveView>
    </PopOnBlock>
  );
}
