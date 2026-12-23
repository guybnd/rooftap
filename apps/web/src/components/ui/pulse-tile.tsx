'use client';

// Hearth 5 (FLUX-276): the shared inset "pulse" tile used by every section
// page's pulse strip (Costs/Setup/Groceries/Appointments). Inset fill, no
// border (H4) — the list/card beneath it owns the one bordered level. Meter
// is optional: tiles that show a signed delta or a bare count (not a
// fraction of a whole) render meter-less.

import { type CSSProperties, type ReactNode } from 'react';
import { usePopLook } from "@/hooks/use-pop-look";
import type { IconComponent } from "@/components/ui/icons";
import { POP_HOME_CHIP, popCalm, type HomeChipKey } from '@homeup/core';
import { cn } from '@/lib/utils';
import { ProgressBar } from './progress-bar';

export type PulseTileTone = 'neutral' | 'success' | 'warning' | 'danger';

const TONE_VALUE_CLASS: Record<PulseTileTone, string> = {
  neutral: 'text-foreground',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
};

const TONE_FILL_CLASS: Record<PulseTileTone, string> = {
  neutral: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
};

export interface PulseTileProps {
  /** Micro-label (T4: 10.5px uppercase +0.1em). */
  label: string;
  /** Tabular, value-first; unit/qualifier text should be wrapped in a muted span by the caller. */
  value: ReactNode;
  /** Omit for a meter-less tile (a delta or bare count, not a fraction of a whole). */
  meter?: { value: number; total: number };
  tone?: PulseTileTone;
  className?: string;
}

export function PulseTile({ label, value, meter, tone = 'neutral', className }: PulseTileProps) {
  return (
    <div className={cn('flex min-h-[44px] flex-col gap-1 rounded-lg bg-muted/40 px-3 py-2.5', className)}>
      <span className="text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground truncate">
        {label}
      </span>
      <span className={cn('text-sm font-semibold tabular-nums', TONE_VALUE_CLASS[tone])}>{value}</span>
      {meter && (
        <ProgressBar
          value={meter.value}
          total={meter.total}
          fillClassName={TONE_FILL_CLASS[tone]}
          status={tone === 'success' ? 'fine' : undefined}
          className="h-[3px]"
        />
      )}
    </div>
  );
}

/**
 * Pop Home's chip under the Now card (round 4 tiles A2, HOUP-885): its own colour and deep-shade drop, the value
 * and a second line, a 10 px hatched bar for the meter, pressed in with a ring while its list shows. Values from
 * core POP_HOME_CHIP. Phone twin: packages/ui PulseTile with `chip`.
 */
export interface PopHomeChipProps {
  chip: HomeChipKey;
  label: string;
  Icon?: IconComponent;
  value: ReactNode;
  /** Kept whole after a value that truncates ("today" after a long bill name). */
  valueEnd?: string;
  sub?: string;
  meter?: { value: number; total: number };
  selected?: boolean;
  onPress?: () => void;
  ariaLabel?: string;
  /** Over budget: the value and the bar turn red. */
  tone?: PulseTileTone;
}

export function PopHomeChip({ chip, label, Icon, value, valueEnd, sub, meter, selected, onPress, ariaLabel, tone }: PopHomeChipProps) {
  const danger = tone === 'danger';
  // The chip's name is what it says on both lines, so a screen reader hears the second line too.
  const words = ariaLabel ?? [label, typeof value === 'string' ? `${value}${valueEnd ? ` ${valueEnd}` : ''}` : null, sub].filter(Boolean).join(', ');
  const C = POP_HOME_CHIP;
  const colour = C.colour[chip];
  const look = usePopLook();
  const { ink } = look;
  const style: CSSProperties = {
    minHeight: C.minHeight,
    padding: `${C.pad.y}px ${C.pad.x}px`,
    gap: C.inner,
    border: `${C.line}px solid ${ink}`,
    borderRadius: C.radius,
    background: look.dark ? popCalm(colour.fill) : colour.fill,
    color: ink,
    // Through a variable, so the pressed class can take the drop away.
    ['--chip-drop' as string]: selected ? 'none' : `${C.drop.x}px ${C.drop.y}px 0 ${colour.shade}`,
    transform: selected ? `translate(${C.selected.dx}px, ${C.selected.dy}px)` : undefined,
    outline: selected ? `${C.selected.ring}px solid ${ink}` : undefined,
    outlineOffset: C.selected.ringGap,
    transition: 'transform .1s, box-shadow .1s',
  };
  const pct = meter && meter.total > 0 ? Math.min(100, (meter.value / meter.total) * 100) : 0;
  const body = (
    <>
      <span className="flex items-center" style={{ gap: C.head.gap, fontSize: C.head.px, fontWeight: Number(C.head.weight), letterSpacing: `${C.head.track}em` }}>
        {Icon && <Icon className="shrink-0" size={C.head.iconPx} strokeWidth={C.head.iconStroke} />}
        <span className="whitespace-nowrap">{label.toUpperCase()}</span>
      </span>
      <span className="flex min-w-0 tabular-nums whitespace-nowrap" style={{ color: danger ? C.danger.ink : undefined, fontSize: C.value.px, fontWeight: Number(C.value.weight), lineHeight: C.value.lineHeight, gap: '0.25em' }}>
        <span className="min-w-0 truncate">{value}</span>
        {valueEnd && <span className="shrink-0">{valueEnd}</span>}
      </span>
      {sub && (
        <span
          style={{ fontSize: C.sub.px, fontWeight: Number(C.sub.weight), opacity: C.sub.opacity, lineHeight: C.sub.lineHeight, display: '-webkit-box', WebkitLineClamp: C.sub.lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
        >
          {sub}
        </span>
      )}
      {meter && (
        <span
          className="block overflow-hidden rounded-full"
          style={{ marginTop: 'auto', height: C.bar.height, border: `${C.bar.line}px solid ${ink}`, background: 'repeating-linear-gradient(-45deg,#fff 0 2.5px,#c9cfcd 2.5px 4.5px)' }}
        >
          <i className="block h-full" style={{ width: `${pct}%`, background: danger ? C.danger.fill : C.bar.fill }} />
        </span>
      )}
    </>
  );
  const cls = 'flex min-w-0 flex-1 flex-col text-left shadow-[var(--chip-drop)]';
  if (!onPress) return <div role="group" aria-label={words} className={cls} style={style}>{body}</div>;
  return (
    <button type="button" aria-label={words} aria-pressed={!!selected} onClick={onPress} className={cn(cls, 'active:translate-x-[3px] active:translate-y-[4px] active:shadow-none')} style={style}>
      {body}
    </button>
  );
}
