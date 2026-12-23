'use client';

// The "To sort" card on Costs (Guy picked it with the quick moves,
// 2026-10-23): this month's new shops, one at a time. The bank's guess is a
// one-tap "Yes", the likely other categories sit under it, and "Other" opens
// the full picker. Saying where a shop goes files it for good (core
// moveCostLine); Skip hides it on this device until the month is over. The
// dots show how many are left. Phone twin: apps/mobile/src/features/costs/to-sort-card.tsx.

import {
  CATEGORY_META,
  useToSortCard,
  type ToSortCardProps,
  TO_SORT_DOT,
} from '@homeup/core';
import { cn } from '@/lib/utils';
import { CategoryGlyph } from './category-glyph';

const LABEL = 'text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground';
const CARD = 'overflow-hidden rounded-3xl border border-border/60 bg-card shadow-[var(--card-shadow)]';
const CHIP = 'flex min-h-11 items-center gap-2 rounded-2xl border border-border px-3 text-sm text-foreground transition-colors hover:bg-muted';

export function ToSortCard(props: ToSortCardProps) {
  const card = useToSortCard(props);
  if (!card) return null;
  const { name, guess } = card;

  return (
    <section className="space-y-2" aria-label="To sort">
      <div className="flex items-center justify-between px-1">
        <p className={LABEL}>To sort</p>
        <p className="text-xs tabular-nums text-muted-foreground">{card.count}</p>
      </div>
      <div className={cn(CARD, 'space-y-3 p-4')}>
        <div className="flex items-center gap-3">
          {guess ? <CategoryGlyph category={guess} /> : <span className="size-7 shrink-0 rounded-[9px] border border-dashed border-muted-foreground/60" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold text-foreground">{name}</p>
            <p className="truncate text-xs tabular-nums text-muted-foreground">{card.meta}</p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{guess ? `Your bank calls it ${CATEGORY_META[guess].label}. Is that right?` : 'Where does it go?'}</p>
        {guess ? (
          <button type="button" onClick={() => card.sort(guess)} className="flex min-h-11 w-full items-center justify-center rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">
            Yes, {CATEGORY_META[guess].label}
          </button>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {card.others.map((c) => (
            <button key={c} type="button" aria-label={`Move to ${CATEGORY_META[c].label}`} onClick={() => card.sort(c)} className={CHIP}>
              <CategoryGlyph category={c} />
              {CATEGORY_META[c].label}
            </button>
          ))}
          <button type="button" aria-label={`Pick a category for ${name}`} onClick={card.other} className={CHIP}>
            Other
          </button>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5" aria-label={card.place}>
            {card.dots.map((dot, n) => (
              <span key={n} className={cn('size-1.5 rounded-full', TO_SORT_DOT[dot])} />
            ))}
          </div>
          <button
            type="button"
            aria-label={`Skip ${name} for now`}
            onClick={card.skip}
            className="min-h-11 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Skip
          </button>
        </div>
      </div>
    </section>
  );
}
