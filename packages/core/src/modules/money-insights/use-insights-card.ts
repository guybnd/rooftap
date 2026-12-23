'use client';

// The "Worth a look" card and its sheet on both apps: the most pressing few,
// the rest by group, and what each one offers.

import { useState } from 'react';
import { feel } from '../../feel';
import { useModules } from '../../modules-store';
import { undoToast } from '../../undo-toast';
import type { CostInsightsCardProps } from '../costs/cost-parts';
import { scoutPrefillHref } from '../shopper/shopper-scout';
import { COST_INSIGHT_GROUPS, withInsightMark, withoutInsightMark, withSubscriptionDecision, type CostInsight, type SubscriptionLine } from './cost-insights';
import { useCostInsights } from './use-cost-insights';

/** Rows the card shows before "See all". */
const SHOWN = 3;

/** One of the things to do about an insight. */
export interface InsightAction {
  id: 'open-item' | 'open-category' | 'compare';
  label: string;
  run: () => void;
}

/** `go` opens a page of the app. */
export function useInsightsCard({ items, goalCents, marks, onMarks, onOpenItem, onOpenCategory, onRemind }: CostInsightsCardProps, go: (href: string) => void) {
  const { insights, subscriptions } = useCostInsights(items, { goalCents, marks });
  const modules = useModules();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const show = (key: string | null) => {
    feel('select');
    setExpanded(key);
    setOpen(true);
  };
  /** Closes the sheet, then goes where the action leads. */
  const leave = (run: () => void) => () => {
    setOpen(false);
    run();
  };
  const actions = (i: CostInsight): InsightAction[] => {
    const list: InsightAction[] = [];
    if (i.action === 'open-category') list.push({ id: 'open-category', label: 'Show the category', run: leave(() => onOpenCategory(i.category ?? null)) });
    if (i.action === 'compare' && i.compare && modules.feature('insights.compare')) {
      const { compare } = i;
      list.push({ id: 'compare', label: 'Compare with Scout', run: leave(() => go(scoutPrefillHref(compare))) });
    }
    if ((i.action === 'open-item' || i.action === 'compare') && i.item) {
      const { item } = i;
      list.push({ id: 'open-item', label: `Open ${item.name}`, run: leave(() => onOpenItem(item)) });
    }
    return list;
  };

  return {
    count: insights.length,
    top: insights.slice(0, SHOWN),
    hasMore: insights.length > SHOWN,
    groups: COST_INSIGHT_GROUPS.map((g) => ({ ...g, insights: insights.filter((i) => i.group === g.id) })).filter((g) => g.insights.length > 0),
    sheet: { open, setOpen, show },
    expanded,
    toggle: (key: string) => {
      feel('select');
      setExpanded((cur) => (cur === key ? null : key));
    },
    actions,
    /** Keeps it away until it changes. */
    hide: (i: CostInsight) => {
      feel('remove');
      onMarks((cur) => withInsightMark(cur, i.key));
      setExpanded(null);
      undoToast('Hidden', () => onMarks((cur) => withoutInsightMark(cur, i.key)));
    },
    /** Keep or Cancel for each subscription, inside the insight that asks. */
    review: {
      subscriptions: subscriptions.map((sub) => ({ sub, choice: sub.kept ? ('keep' as const) : sub.cancelling ? ('cancel' as const) : null })),
      decided: subscriptions.filter((s) => s.kept || s.cancelling).length,
      decide: (s: SubscriptionLine, choice: 'keep' | 'cancel') => {
        feel('tick');
        onMarks((cur) => withSubscriptionDecision(cur, s, choice));
        if (choice === 'cancel' && !s.cancelling && onRemind && s.item) onRemind(s);
      },
    },
  };
}

export type InsightsReview = ReturnType<typeof useInsightsCard>['review'];
