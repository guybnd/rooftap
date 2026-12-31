'use client';

// A list's group label ("Overdue", "Files", "People"): small capitals with an
// optional count. Under Pop it sits on one solid marker stroke in the page's
// label colour (globals.css draws it), or in its tone's.
// Phone twin: GroupLabel in @homeup/ui.
import type { CSSProperties, ReactNode } from 'react';
import { GROUP_LABEL_TONES, popPick, type GroupLabelTone } from '@homeup/core';
import { usePopLook } from '@/hooks/use-pop-look';
import { cn } from '@/lib/utils';

export function GroupLabel({
  children,
  count,
  tone,
  className,
}: {
  children: ReactNode;
  /** Shown after the label in lighter figures. */
  count?: number | string | null;
  /** How urgent its list is, as the stroke's colour under Pop. */
  tone?: GroupLabelTone;
  className?: string;
}) {
  const look = usePopLook();
  return (
    <div className={cn('flex items-baseline gap-2', className)}>
      <h2 data-tone={tone} className="text-micro-label uppercase tracking-[0.1em] text-muted-foreground" style={tone ? ({ '--pop-mk-label': popPick(look, GROUP_LABEL_TONES[tone]) } as CSSProperties) : undefined}>
        {children}
      </h2>
      {count != null && count !== '' && <span className="text-xs tabular-nums text-muted-foreground/60">{count}</span>}
    </div>
  );
}
