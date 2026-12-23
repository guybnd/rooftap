'use client';

// Home's Budget and Bills Spaces on both apps: the Costs header in small, its category bars, what the Costs glance
// card needs, a new cost, and the bills of the next 30 days.

import { useCallback } from 'react';
import { useStoreHelpers } from '../data/create-group-store';
import { costItems$ } from '../data/stores/cost-items-store';
import { daysUntilLabel } from '../hero';
import { SPACE_COLLAPSED_ROWS, buildBillsLens, buildBudgetLens } from '../home-lens';
import { useSheetValue } from '../hooks/use-sheet-value';
import { goalStatus, goalTone, monthLongName } from '../modules/costs/cost-month-view';
import { readRecentSpendPrefs } from '../modules/costs/recent-spend';
import { useCurrentCostMonth, useMonthTotals } from '../modules/costs/up-overview';
import type { CostsGlanceCardProps } from '../modules/costs/use-costs-glance';
import type { CostInsightMarks } from '../modules/money-insights/cost-insights';
import { useInsightMarks } from '../modules/money-insights/use-cost-insights';
import { useModules } from '../modules-store';
import { formatMoney } from '../money-format';
import type { CostItem, Group, UserSettings } from '../types';
import { useSaveSettings } from '../use-user-setting';
import { MONEY_SPACE_FILL_CLASS } from './home-parts';

export interface BudgetSpaceInput {
  group: Group;
  currentUserId: string | null;
  costItems: CostItem[];
  budgetCents: number | null;
  /** Filtered to its shortcut, it shows its category bars too. */
  expanded: boolean;
  now: Date;
  settings: UserSettings | null | undefined;
  openCosts: () => void;
  /** How long the new cost sheet takes to slide away. 0 where sheets close at once. */
  exitMs?: number;
}

export function useBudgetSpace({ group, currentUserId, costItems, budgetCents, expanded, now, settings, openCosts, exitMs }: BudgetSpaceInput) {
  const modules = useModules();
  const { writeRow } = useStoreHelpers(costItems$(group.id), currentUserId);
  const month = useCurrentCostMonth(costItems);
  const lens = buildBudgetLens(costItems, budgetCents, now, useMonthTotals(costItems));
  const tone = month ? goalTone(month, budgetCents, now) : 'neutral';
  const discount = lens.endingDiscounts[0];

  // Worth a look keeps the marks Costs keeps (user_settings.money_insight_marks).
  const { save } = useSaveSettings();
  const saveMarks = useCallback((marks: CostInsightMarks) => save({ money_insight_marks: marks }), [save]);
  const [marks, onMarks] = useInsightMarks(settings?.money_insight_marks, modules.server('costs.insight-marks') ? saveMarks : null);

  const glance: CostsGlanceCardProps = {
    bare: true,
    items: costItems,
    goalCents: budgetCents,
    current: true,
    recentPrefs: readRecentSpendPrefs(settings?.costs_recent_spend),
    insights: modules.feature('hub.money-insights') ? { marks, onMarks, onRemind: null } : null,
    onOpenPayments: openCosts,
    onOpenItem: openCosts,
    onOpenCategory: openCosts,
  };

  const sheet = useSheetValue<true>({ exitMs });
  return {
    /** Paid so far, and what it is out of. Null before the bank's payments are in: a total without them jumps once they land. */
    figure: month ? { paid: formatMoney(month.paidCents), of: budgetCents != null ? `of ${formatMoney(budgetCents)}` : `spent in ${monthLongName(month.month)}` } : null,
    /** Solid: paid so far. Faint: what is still to come this month. Null with no goal. */
    meter:
      month && budgetCents != null
        ? { value: month.paidCents, expected: month.expectedCents, total: budgetCents, fillClassName: MONEY_SPACE_FILL_CLASS[tone], status: tone === 'success' ? ('fine' as const) : undefined }
        : null,
    /** No goal yet: say what one gives. */
    askForGoal: month != null && budgetCents == null,
    status: month ? goalStatus(month, budgetCents, now) : [],
    discountNote: discount ? `${discount.label} discount ends ${daysUntilLabel(discount.days)}.` : null,
    bars: expanded && month ? lens.categories.map((c) => ({ key: c.key, label: c.label, amount: formatMoney(c.cents), value: c.cents, total: lens.spentCents })) : [],
    glance,
    addCost: () => sheet.show(true),
    sheet: {
      open: sheet.open,
      key: sheet.key,
      close: () => sheet.hide(),
      onSave: (cost: CostItem) => {
        writeRow(cost);
        sheet.hide();
      },
    },
  };
}

/** The bills of the next 30 days: the first few, or all of them when `expanded`. */
export function billsSpace(costItems: CostItem[], expanded: boolean, now: Date) {
  const lens = buildBillsLens(costItems, now);
  const shown = expanded ? lens.rows : lens.rows.slice(0, SPACE_COLLAPSED_ROWS);
  const categoryOf = new Map(costItems.map((c) => [c.id, c.category]));
  return {
    empty: lens.rows.length === 0,
    /** Null when only discounts end in the window. */
    due: lens.dueCount > 0 ? { total: formatMoney(lens.totalCents), across: `due across ${lens.dueCount} ${lens.dueCount === 1 ? 'bill' : 'bills'}` } : null,
    rows: shown.map((row) => ({
      key: row.key,
      name: row.name,
      provider: row.provider,
      category: categoryOf.get(row.costId) ?? null,
      when: row.discountEnding ? `Discount ends ${daysUntilLabel(row.days)}` : daysUntilLabel(row.days),
      /** A discount about to end reads as a warning. */
      warn: row.discountEnding,
      amount: row.cents != null ? formatMoney(row.cents) : null,
    })),
    hidden: lens.rows.length - shown.length,
  };
}
