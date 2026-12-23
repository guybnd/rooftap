'use client';

// Money insights on Costs (the money-insights module, Oct 23): a "Worth a
// look" card with the three most pressing, and "See all" opening a sheet
// grouped into Heads up, Save, Reconsider and Going well. Tapping a row in the
// sheet opens its actions: open the cost or category, compare with Scout,
// review the subscriptions (Keep or Cancel each one, with a reminder task to
// cancel; a decided one comes back after the person's ask-again time), or hide
// it. The list comes from core useCostInsights, the same on both apps. Phone
// twin: apps/mobile/src/features/costs/cost-insights.tsx.

import { type ComponentType } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  CalendarClock,
  CalendarRange,
  ChevronRight,
  Clock,
  Gauge,
  Layers,
  Repeat,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "@/components/ui/icons";
import {
  useInsightsCard,
  type InsightAction,
  type InsightsReview,
  subscriptionNote,
  type CostInsight,
  INSIGHT_TONE_CLASS,
  type CostInsightsCardProps,
} from '@homeup/core';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { LeadingTile } from '@/components/ui/leading-tile';
import { cn } from '@/lib/utils';

const LABEL = 'text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground';
const CARD = 'overflow-hidden rounded-3xl border border-border/60 bg-card shadow-[var(--card-shadow)]';
const SHEET =
  'max-h-[88dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-popover px-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-popover-foreground shadow-2xl shadow-black/50 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:pt-4';
const CHIP = 'inline-flex min-h-8 items-center rounded-full border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted';
const ICON: Record<CostInsight['kind'], ComponentType<{ className?: string }>> = {
  short: Wallet,
  missing: Clock,
  differs: ArrowLeftRight,
  price: TrendingUp,
  'price-down': TrendingDown,
  new: Repeat,
  ahead: Gauge,
  subscriptions: Repeat,
  overlap: Layers,
  ending: CalendarClock,
  yearly: CalendarRange,
  under: Sparkles,
  goal: Sparkles,
};

export function CostInsightsCard(props: CostInsightsCardProps) {
  const router = useRouter();
  const card = useInsightsCard(props, (href) => router.push(href));
  if (!card.count) return null;
  const { sheet, expanded } = card;

  return (
    <section className={props.bare ? undefined : 'space-y-2'} aria-label="Worth a look">
      {props.bare ? null : <h2 className={cn(LABEL, 'px-1')}>Worth a look</h2>}
      <div className={props.bare ? undefined : CARD}>
        {card.top.map((i, n) => (
          <InsightRow key={i.key} insight={i} divided={n > 0} onClick={() => sheet.show(i.key)} />
        ))}
        {card.hasMore && (
          <button
            type="button"
            onClick={() => sheet.show(null)}
            className="flex min-h-11 w-full items-center justify-between border-t border-border/60 px-4 text-sm font-medium text-primary hover:bg-muted/40"
          >
            <span>See all {card.count}</span>
            <ChevronRight className="size-4" />
          </button>
        )}
      </div>

      <BottomSheet
        open={sheet.open}
        onOpenChange={sheet.setOpen}
        overlayClassName="bg-black/40"
        className={SHEET}
        handleClassName="sm:hidden"
        popupProps={{ 'aria-label': 'Worth a look' }}
      >
        <h3 className="px-1 pb-1 pt-1 font-heading text-lg font-semibold">Worth a look</h3>
        <p className="px-1 pb-2 text-xs text-muted-foreground">Tap one for what you can do. Hiding one keeps it away until it changes.</p>
        {card.groups.map((g) => (
            <div key={g.id} className="pb-2">
              <h4 className={cn(LABEL, 'px-1 pb-1 pt-3')}>{g.label}</h4>
              <div className="overflow-hidden rounded-2xl bg-muted/40">
                {g.insights.map((i, n) => (
                  <div key={i.key} className={cn(n > 0 && 'border-t border-border/60')}>
                    <InsightRow insight={i} divided={false} expanded={expanded === i.key} onClick={() => card.toggle(i.key)} />
                    {expanded === i.key && (
                      <InsightActions actions={card.actions(i)} review={i.action === 'review' ? card.review : null} onHide={() => card.hide(i)} />
                    )}
                  </div>
                ))}
              </div>
            </div>
        ))}
      </BottomSheet>
    </section>
  );
}

function InsightRow({ insight: i, divided, expanded, onClick }: { insight: CostInsight; divided: boolean; expanded?: boolean; onClick: () => void }) {
  const Icon = ICON[i.kind];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className={cn('flex min-h-[55px] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/40', divided && 'border-t border-border/60')}
    >
      <LeadingTile sectionId="costs" Icon={Icon} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{i.title}</span>
        <span className="block truncate text-xs text-muted-foreground tabular-nums">{i.detail}</span>
      </span>
      {i.figure && <span className={cn('shrink-0 text-xs font-semibold tabular-nums', INSIGHT_TONE_CLASS[i.figure.tone])}>{i.figure.text}</span>}
    </button>
  );
}

function InsightActions({ actions, review, onHide }: { actions: InsightAction[]; review: InsightsReview | null; onHide: () => void }) {
  return (
    <div className="space-y-2 px-4 pb-3 pl-[64px]">
      {review && <SubscriptionReview {...review} />}
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <button key={a.id} type="button" className={CHIP} onClick={a.run}>
            {a.label}
          </button>
        ))}
        <button type="button" className={cn(CHIP, 'text-muted-foreground')} onClick={onHide}>
          Hide
        </button>
      </div>
    </div>
  );
}

/** Keep or Cancel each subscription; the bar counts the ones decided. */
function SubscriptionReview({ subscriptions, decided, decide }: InsightsReview) {
  return (
    <div className="space-y-2">
      <div
        className="h-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Subscriptions decided"
        aria-valuemin={0}
        aria-valuemax={subscriptions.length}
        aria-valuenow={decided}
      >
        <div className="h-full rounded-full bg-success transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(decided / Math.max(1, subscriptions.length)) * 100}%` }} />
      </div>
      <ul className="divide-y divide-border/60 rounded-xl bg-card">
        {subscriptions.map(({ sub: s, choice }) => {
          return (
            <li key={s.key} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{s.name}</span>
                <span className="block truncate text-xs text-muted-foreground tabular-nums">{subscriptionNote(s)}</span>
              </span>
              <span role="radiogroup" aria-label={`Keep or cancel ${s.name}`} className="inline-flex shrink-0 rounded-full border border-border p-0.5">
                {(['keep', 'cancel'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={choice === c}
                    onClick={() => decide(s, c)}
                    className={cn(
                      'min-h-7 rounded-full px-3 text-xs font-medium transition-colors',
                      choice === c ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {c === 'keep' ? 'Keep' : 'Cancel'}
                  </button>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
