// What the web and phone screens of Costs share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { CostCategory, CostCadence, CostItem } from '../../types';
import type { CostInsightMarks, SubscriptionLine } from '../money-insights/cost-insights';
import type { RowMenu } from '../../row-actions';
import { type SpendingTransaction, costCategoryFromUp, type MakeCostPreview } from './up-bank';
import type { GoalStatusLine } from './cost-month-view';

export interface CategoryPick {
  title: string;
  current: CostCategory | null;
  likely: CostCategory[];
  /** For one payment: whether its shop's other payments move with it. */
  scope?: { label: string; hint: string } | null;
  onPick: (category: CostCategory, wholeShop: boolean) => void;
}

/** How often, as the cost sheet offers it: a one-off first, the usual new cost. */
export const COST_CADENCE_CHOICES: { value: CostCadence; label: string }[] = [
  { value: 'one_off', label: 'One-off' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'fortnightly', label: 'Fortnightly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
];

export const COST_CADENCE_OPTIONS: CostCadence[] = ['weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly', 'one_off'];

export interface CostDocumentsProps {
  costItemId: string;
  groupId: string;
  onCountChange?: (count: number) => void;
}

export const INSIGHT_TONE_CLASS = { warning: 'text-warning', success: 'text-success', muted: 'text-muted-foreground' } as const;

export interface CostInsightsCardProps {
  items: readonly CostItem[];
  goalCents: number | null;
  marks: CostInsightMarks;
  /** Changes this person's marks from the latest ones. */
  onMarks: (update: (cur: CostInsightMarks) => CostInsightMarks) => void;
  onOpenItem: (item: CostItem) => void;
  onOpenCategory: (category: CostCategory | null) => void;
  /** Adds a "Cancel it?" reminder task; null when Tasks is off. */
  onRemind: ((sub: SubscriptionLine) => void) | null;
  /** Just the rows, for a page of the Costs glance card (which draws the label and frame). */
  bare?: boolean;
}

export interface CostRowSheetState {
  menu: RowMenu;
  category: CostCategory | null;
  /** The figure on the right of the header. */
  amount?: string;
  /** One caption under the title. */
  meta?: string;
}

/** Inside another card: a rule above instead of a frame. */
export const GLANCE_BARE_CLASS = 'overflow-hidden border-y border-border/60';

/** A latest payment's category: its cost line's, else the bank's. */
export function latestCategory(t: SpendingTransaction, line: CostItem | undefined): CostCategory | null {
  return line?.category ?? (t.category ? costCategoryFromUp(t.category) : null);
}

export const SPEND_VERDICT_CLASS = { under: 'text-success', usual: 'text-muted-foreground', over: 'text-warning' } as const;

export const COST_SCOPE_OPTIONS = [
  { value: 'household', label: 'Household' },
  { value: 'mine', label: 'Personal' },
] as const;

/** Shades for a category's lines, so neighbours in a bar stand apart. */
export const COST_LINE_SHADES = ['opacity-100', 'opacity-70', 'opacity-50', 'opacity-85', 'opacity-60', 'opacity-40'];

export const GOAL_STATUS_DOT_CLASS: Record<GoalStatusLine['tone'], string> = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-destructive', neutral: 'bg-muted-foreground' };

export type CostsView = 'plan' | 'money';

export const MAKE_COST_CADENCE_WORD: Record<MakeCostPreview['cadence'], string> = {
  weekly: 'a week',
  fortnightly: 'a fortnight',
  monthly: 'a month',
  quarterly: 'a quarter',
  yearly: 'a year',
  one_off: 'once',
};
