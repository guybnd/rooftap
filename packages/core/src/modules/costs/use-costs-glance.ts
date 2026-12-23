'use client';

// The Costs glance card (Guy, 2026-10-23), on Costs and in Home's Budget space
// on both apps: the last payments with recent spending on top, and the money
// insights. A page with nothing to say is null and does not show.

import { useCallback, useMemo } from 'react';
import { useToday } from '../../hooks/use-today';
import { timeAgo } from '../../relative-time';
import type { CostCategory, CostItem } from '../../types';
import type { CostInsightMarks } from '../money-insights/cost-insights';
import { hasUnseenInsights, markInsightsSeen, useSeenInsights } from '../money-insights/seen-insights';
import { useCostInsights } from '../money-insights/use-cost-insights';
import type { CostInsightsCardProps } from './cost-parts';
import { DEFAULT_RECENT_SPEND, recentBillsNote, recentDayLabel, type RecentBar, type RecentSpendPrefs } from './recent-spend';
import type { SpendingTransaction, UpBankApi } from './up-bank';
import { useUpOverview } from './up-overview';
import { signedAmount, usePaymentCategory } from './use-money-view';
import { useRecentSpend } from './use-recent-spend';

/** How many of the last payments the card lists. */
const LATEST = 3;

export interface CostsGlanceInput {
  items: readonly CostItem[];
  goalCents: number | null;
  /** The month on show is this one: the card only shows then. */
  current: boolean;
  recentPrefs?: RecentSpendPrefs;
  /** The person's marks. Null with the money-insights module off. */
  marks: CostInsightMarks | null;
}

/** The glance card on both apps. */
export interface CostsGlanceCardProps {
  items: readonly CostItem[];
  goalCents: number | null;
  /** The month on show is this one: the card only shows then. */
  current: boolean;
  /** Recent spending on the Latest page (set in Costs settings). */
  recentPrefs?: RecentSpendPrefs;
  /** The money-insights module's Worth a look page. Null when it is off. */
  insights: Pick<CostInsightsCardProps, 'marks' | 'onMarks' | 'onRemind'> | null;
  /** A tap on a latest payment. */
  onOpenPayments: () => void;
  /** A hold or a right-click on a latest payment (move it). Null for none. */
  onMovePayment?: ((t: SpendingTransaction) => void) | null;
  /** The "Change" link under an open recent window. Null hides it. */
  onSettings?: (() => void) | null;
  onOpenItem: (item: CostItem) => void;
  onOpenCategory: (category: CostCategory | null) => void;
  /** Drawn inside another card (Home's Budget space): no frame of its own. */
  bare?: boolean;
}

/** One page of the card. */
export interface GlancePage<Node> {
  key: string;
  label: string;
  /** Something new on the page: a dot on its tab. */
  dot?: boolean;
  node: Node;
}

/** A payment in the card's list. */
export interface GlancePayment {
  payment: SpendingTransaction;
  category: CostCategory | null;
  meta: string;
  amount: string;
}

export function useCostsGlance(api: UpBankApi, { items, goalCents, current, recentPrefs = DEFAULT_RECENT_SPEND, marks }: CostsGlanceInput) {
  const { data } = useUpOverview();
  const { insights } = useCostInsights(items, { goalCents, marks });
  const insightKeys = marks ? insights.map((i) => i.key).join('|') : '';
  const seen = useSeenInsights();
  const lineById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const categoryOf = usePaymentCategory(items);
  const latest = (data?.recent ?? []).slice(0, LATEST);
  const recent = useRecentSpend(api, items, recentPrefs);
  // "3d ago" moves on at midnight, also inside a memoised card.
  useToday();

  const row = (t: SpendingTransaction): GlancePayment => {
    const line = t.costItemId ? lineById.get(t.costItemId) : undefined;
    return {
      payment: t,
      category: categoryOf(t),
      meta: [t.pending ? 'Pending' : null, timeAgo(t.occurredAt), line ? line.name : t.categoryLabel].filter(Boolean).join(' · '),
      amount: signedAmount(t.amountCents),
    };
  };
  /** Stable, so a card that watches its open page does not run again on every render. */
  const onPage = useCallback((page: string) => {
    if (page === 'insights') markInsightsSeen(insightKeys.split('|'));
  }, [insightKeys]);

  const { open, bars, payments, day } = recent;
  return {
    latest:
      current && (latest.length > 0 || recent.windows.length > 0)
        ? {
            ...recent,
            rows: latest.map(row),
            /** "Bills left out" under the windows, while none is open. */
            billsNote: open == null ? recentBillsNote(recent.windows) : null,
            /** The open window: its bars and its payments (null while they load). */
            detail:
              open != null && bars
                ? {
                    chart: recentBarScale(bars, recent.windows.find((w) => w.days === open)?.usualCents ?? null, open),
                    rows: payments ? payments.map(row) : null,
                    emptyText: day ? `Nothing went out on ${recentDayLabel(day)}.` : 'Nothing went out.',
                    waitText: recent.error ?? 'Reading payments',
                    foot: [
                      payments ? `${payments.length} ${payments.length === 1 ? 'payment' : 'payments'}${day ? ` on ${recentDayLabel(day)}` : ''}` : null,
                      recentPrefs.skipBills ? 'Bills left out' : null,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  }
                : null,
          }
        : null,
    /** The insights page, with a dot while one is new to this device. */
    insights: current && insightKeys ? { unseen: hasUnseenInsights(insightKeys.split('|'), seen) } : null,
    onPage,
  };
}

export type CostsGlanceLatest = NonNullable<ReturnType<typeof useCostsGlance>['latest']>;

export interface RecentBarScale {
  bars: readonly RecentBar[];
  /** A usual day: the usual stretch spread over its days. */
  usualDay: number | null;
  /** How tall `cents` stands in a chart this high. */
  heightOf: (cents: number, chartHeight: number) => number;
}

export function recentBarScale(bars: readonly RecentBar[], usualCents: number | null, days: number): RecentBarScale {
  const usualDay = usualCents != null ? usualCents / days : null;
  const top = Math.max(1, ...bars.map((b) => b.cents), usualDay ?? 0);
  return { bars, usualDay, heightOf: (cents, chartHeight) => Math.round((cents / top) * chartHeight) };
}
