// What both apps' Costs and Money screens show for a month, read off a
// CostMonth (cost-month.ts): the income tiles, the chart bars, a line's second
// row, a payment's row and the month and day labels. The screens only lay
// these out, so web (apps/web/src/app/costs) and the phone
// (apps/mobile/src/features/costs) can't drift apart.

import { CADENCE_LABEL, CATEGORY_META } from './costs';
import { formatMoney } from '../../money-format';
import { costCategoryLabel, type CostMonth, type CostMonthCategory, type CostMonthLine } from './cost-month';
import { bankDayLabel, bankMatchParts, type BankTransactionView } from './up-bank';
import type { CostCategory, CostItem } from '../../types';
import { formatDate, formatDateTime } from '../../locale';

export interface MoneyFlow {
  incomeLabel: string;
  income: number;
  incomeHint?: string;
  leftLabel: string;
  left: number;
  leftHint?: string;
}

/**
 * The income and "in vs out" tiles: what actually came in and went out, with
 * the month-end estimate as the subtitle. A future month has no actuals, so
 * it shows the estimate itself.
 */
export function moneyFlow(month: CostMonth): MoneyFlow | null {
  const expected = month.incomeExpectedCents;
  if (expected == null) return null;
  if (month.when === 'future') {
    return { incomeLabel: 'Expected income', income: expected, leftLabel: 'Expected left', left: expected - month.expectedCents };
  }
  const left = month.incomeCents - month.paidCents;
  if (month.when === 'past') return { incomeLabel: 'Income', income: month.incomeCents, leftLabel: 'Left over', left };
  return {
    incomeLabel: 'Income so far',
    income: month.incomeCents,
    incomeHint: expected > month.incomeCents ? `About ${formatMoney(expected)} expected` : undefined,
    leftLabel: 'In vs out so far',
    left,
    leftHint: `About ${signedMoney(expected - month.expectedCents)} by month end`,
  };
}

const CATEGORY_ORDER = Object.keys(CATEGORY_META) as CostCategory[];

export interface BarSegment {
  key: string;
  category: CostCategory | null;
  cents: number;
  label: string;
  /** 0 for a category; a line's place in its category, for its shade. */
  shade: number;
}

/** A category's key in the chart and the open-category state: its id, or 'none'. */
export function costCategoryKey(category: CostCategory | null): string {
  return category ?? 'none';
}

/**
 * A month's chart bar: paid split by category (in a fixed order, so colours
 * line up month to month) and what's to come. With a category picked, its
 * shops and costs instead, each in a shade of the category's colour, in the
 * order `lineRank` gives (biggest over the chart first).
 *
 * `paid` is the month's own total, refunds taken off. A refund has no segment
 * to draw, so the segments can add up to more: `drawn` is their sum, for the
 * chart's scale.
 */
export function monthBar(m: CostMonth, focus: string | null, lineRank: ReadonlyMap<string, number>): { paid: number; drawn: number; toCome: number; segments: BarSegment[] } {
  const cats = m.categories.filter((c) => !focus || costCategoryKey(c.category) === focus);
  const toCome = focus ? cats.reduce((s, c) => s + c.toComeCents, 0) : m.toComeCents;
  if (focus) {
    const c = cats[0];
    const segments = (c?.lines ?? [])
      .filter((l) => l.paidCents > 0)
      .sort((a, b) => (lineRank.get(a.key) ?? 99) - (lineRank.get(b.key) ?? 99))
      .map((l) => ({ key: l.key, category: c.category, cents: l.paidCents, label: l.name, shade: lineRank.get(l.key) ?? 0 }));
    return { paid: c?.paidCents ?? 0, drawn: sumSegments(segments), toCome, segments };
  }
  const rank = (c: CostCategory | null) => (c ? CATEGORY_ORDER.indexOf(c) : CATEGORY_ORDER.length);
  const segments = cats
    .filter((c) => c.paidCents > 0)
    .sort((a, b) => rank(a.category) - rank(b.category))
    .map((c) => ({ key: costCategoryKey(c.category), category: c.category, cents: c.paidCents, label: costCategoryLabel(c.category), shade: 0 }));
  return { paid: m.paidCents, drawn: sumSegments(segments), toCome, segments };
}

function sumSegments(segments: BarSegment[]): number {
  return segments.reduce((s, x) => s + x.cents, 0);
}

/** The spend bar's categories with each one's part of the bar. The parts fill it exactly, also when another category is a refund. */
export function spendBarParts(m: CostMonth): { category: CostCategory | null; paidCents: number; percent: number }[] {
  const paid = m.categories.filter((c) => c.paidCents > 0);
  const total = paid.reduce((s, c) => s + c.paidCents, 0);
  return paid.map((c) => ({ category: c.category, paidCents: c.paidCents, percent: (c.paidCents / total) * 100 }));
}

/** A picked category's lines ranked by what they paid over the chart, biggest first. */
export function lineRanks(months: CostMonth[], focus: string | null): Map<string, number> {
  const totals = new Map<string, number>();
  if (focus) {
    for (const m of months) {
      for (const l of m.categories.find((c) => costCategoryKey(c.category) === focus)?.lines ?? []) totals.set(l.key, (totals.get(l.key) ?? 0) + l.paidCents);
    }
  }
  return new Map([...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k], i) => [k, i]));
}

/** The amount a line's row and its sheet show: what was paid (below zero after a refund), else "~" what is to come, else the cost's own price. */
export function costLineAmountLabel(l: Pick<CostMonthLine, 'kind' | 'paidCents' | 'toComeCents' | 'item'>): string {
  if (l.paidCents !== 0) return formatMoney(l.paidCents);
  const cadence = l.item && l.kind !== 'shop' && l.item.cadence !== 'one_off' ? CADENCE_LABEL[l.item.cadence] : '';
  if (l.toComeCents > 0) return `~${formatMoney(l.toComeCents)}${cadence}`;
  // A shop's own cost line only remembers its category, so its amount is never the row's.
  return l.kind === 'shop' || !l.item ? formatMoney(0) : `${formatMoney(l.item.amount)}${cadence}`;
}

/** A line that adds nothing the household has paid yet: drawn quieter. */
export function costLineIsGhost(l: Pick<CostMonthLine, 'kind' | 'paidCents' | 'toComeCents' | 'undated'>): boolean {
  return l.kind === 'usual' || l.kind === 'target' || !!l.undated || (l.paidCents === 0 && l.toComeCents > 0);
}

/** The colour of a line's second row: money still due, a payment that came through, or neither. A planned amount is no payment. */
export function lineMetaTone(l: Pick<CostMonthLine, 'kind' | 'paidCents' | 'toComeCents' | 'planned'>): 'due' | 'paid' | 'plain' {
  if (l.kind !== 'recurring' || l.planned) return 'plain';
  if (l.paidCents !== 0) return 'paid';
  return l.toComeCents > 0 ? 'due' : 'plain';
}
/** That colour as a text class, for both apps. */
export const LINE_META_CLASS = { due: 'text-warning', paid: 'text-success', plain: 'text-muted-foreground' } as const;

/** A line's second row: "5 payments · last Tue", "Paid Oct 1", "Due Oct 28", "Usual for the rest of October", "Not counted yet, add a date". */
export function lineMeta(l: CostMonthLine, name: string, now: Date = new Date()): string | null {
  if (l.kind === 'usual') return `Usual for the rest of ${name}`;
  if (l.planCents) return l.kind === 'target' ? `Your ${formatMoney(l.planCents)} plan, used up` : `Rest of your ${formatMoney(l.planCents)} plan`;
  if (l.planned) return 'Planned, before your bank data';
  if (l.kind === 'target') return 'A plan the payments replaced, not counted';
  if (l.undated) return 'Not counted yet, add a date';
  // Only a refund, or more back than was spent.
  if (l.kind === 'shop' && l.paidCents < 0) return `Refund${l.date ? ` · last ${bankDayLabel(l.date, now)}` : ''}`;
  if (l.kind === 'shop') return `${l.count} payment${l.count === 1 ? '' : 's'}${l.date ? ` · last ${bankDayLabel(l.date, now)}` : ''}`;
  if (l.item?.archived) return costEndedLabel(l.item);
  if (l.kind === 'recurring') {
    if (l.paidCents < 0) return `Refund ${l.date ? costDayLabel(l.date) : ''}`.trim();
    if (l.paidCents > 0) return `Paid ${l.date ? costDayLabel(l.date) : ''}`.trim();
    return l.date ? `Due ${costDayLabel(l.date)}` : 'Due';
  }
  return l.date ? costDayLabel(l.date) : null;
}

/** "Ended 23 Dec", the day a cost was archived; "Archived" when the server doesn't keep the day. */
export function costEndedLabel(item: Pick<CostItem, 'archived_on'>): string {
  return item.archived_on ? `Ended ${costDayLabel(item.archived_on)}` : 'Archived';
}

/** A category's second row: "$255 in trips so far" while its estimate stands, else "12 payments · 3 shops · Due Oct 28", "2 costs". */
export function categoryMeta(c: Pick<CostMonthCategory, 'category' | 'lines' | 'planSpentCents'>, when: CostMonth['when']): string {
  if (c.planSpentCents) return `${formatMoney(c.planSpentCents)} ${c.category === 'grocery_estimate' ? 'in trips' : 'spent'}${when === 'past' ? '' : ' so far'}`;
  const shops = c.lines.filter((l) => l.kind === 'shop');
  const payments = shops.reduce((s, l) => s + l.count, 0);
  const due = c.lines.filter((l) => l.kind === 'recurring' && l.toComeCents > 0 && l.paidCents === 0);
  if (!payments && !due.length) {
    const costs = c.lines.filter((l) => l.kind !== 'usual').length;
    return `${costs} cost${costs === 1 ? '' : 's'}`;
  }
  return [
    payments ? `${payments} payment${payments === 1 ? '' : 's'}${shops.length > 1 ? ` · ${shops.length} shops` : ''}` : null,
    due.length === 1 && due[0].date ? `Due ${costDayLabel(due[0].date)}` : due.length ? `${due.length} due` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A category's amount, and what is still to come under it. While an estimate covers the spending, the plan is the one amount. */
export function categoryAmounts(c: Pick<CostMonthCategory, 'paidCents' | 'toComeCents' | 'planSpentCents'>): { cents: number; toComeCents: number } {
  return c.planSpentCents ? { cents: c.paidCents + c.toComeCents, toComeCents: 0 } : { cents: c.paidCents, toComeCents: c.toComeCents };
}

/** A payment's second row in the Money view: "Pending · Groceries · line Coles · note · Guy". */
export function bankRowMeta(t: BankTransactionView, line: CostItem | null, categoryLabel: string | null, owner: string | null): string {
  return [
    t.pending ? 'Pending' : null,
    t.isTransfer ? 'Transfer' : t.amountCents > 0 ? 'Money in' : categoryLabel ?? 'No category yet',
    line ? `line ${line.name}` : null,
    t.note,
    owner,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A cost line's bank rule in words: `Payments to "Coles" or #groceries`. */
export function bankMatchLabel(match: string): string {
  const parts = bankMatchParts(match);
  if (parts.length > 1) return `Payments to ${parts.map((p) => (p.startsWith('#') ? p : `"${p}"`)).join(' or ')}`;
  return match.startsWith('#') ? `Tagged ${match}` : `Payments to "${match}"`;
}

/** "October" from a YYYY-MM key. */
export function monthLongName(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return formatDateTime(new Date(y, m - 1, 1), { month: 'long' });
}

/** "Oct" from a YYYY-MM key. */
export function monthShortName(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return formatDateTime(new Date(y, m - 1, 1), { month: 'short' }).slice(0, 3);
}

/** "Oct 31", the last day of a YYYY-MM key's month. */
export function monthLastDayLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return formatDate(new Date(y, m, 0), { month: 'short', day: 'numeric' });
}

/** "Oct 28" from a YYYY-MM-DD day or an instant. */
export function costDayLabel(date: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00`) : new Date(date);
  return formatDate(d, { month: 'short', day: 'numeric' });
}

/** Money with its sign: "+$120", "−$45". */
export function signedMoney(cents: number): string {
  return `${cents < 0 ? '−' : '+'}${formatMoney(Math.abs(cents))}`;
}

export interface GoalStatusLine {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  /** The bold lead: "Under goal so far." */
  lead: string;
  /** The quieter rest: "$846 left with 7 days to go." */
  detail?: string;
}

/**
 * The hero's status lines under the spend bar. Spent so far and the month-end
 * estimate get a line each, so a month that is under the goal today but
 * heading over says both instead of one red "over goal". Heading over is a
 * warning; only money already spent past the goal is red.
 */
export function goalStatus(month: CostMonth, goalCents: number | null, today: Date = new Date()): GoalStatusLine[] {
  const end = monthLastDayLabel(month.month);
  if (month.when === 'past') {
    if (!goalCents) return [{ tone: 'neutral', lead: 'Finished month.' }];
    const off = goalCents - month.paidCents;
    return [off >= 0 ? { tone: 'success', lead: `Finished ${formatMoney(off)} under goal.` } : { tone: 'danger', lead: `Finished ${formatMoney(-off)} over goal.` }];
  }
  if (month.when === 'future') {
    if (!goalCents) return [{ tone: 'neutral', lead: 'Forecast.' }];
    const off = goalCents - month.expectedCents;
    return [off >= 0 ? { tone: 'success', lead: `Looks ${formatMoney(off)} under goal.` } : { tone: 'warning', lead: `Looks ${formatMoney(-off)} over goal.` }];
  }
  const toCome = month.toComeCents > 0 ? `${formatMoney(month.toComeCents)} still to come.` : undefined;
  if (!goalCents) return [{ tone: 'neutral', lead: `About ${formatMoney(month.expectedCents)} by ${end}.`, detail: toCome }];
  const [y, m] = month.month.split('-').map(Number);
  const daysLeft = Math.max(0, new Date(y, m, 0).getDate() - today.getDate());
  const togo = daysLeft === 0 ? 'on the last day' : `with ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to go`;
  const left = goalCents - month.paidCents;
  const now: GoalStatusLine =
    left >= 0
      ? { tone: 'success', lead: 'Under goal so far.', detail: `${formatMoney(left)} left ${togo}.` }
      : { tone: 'danger', lead: `${formatMoney(-left)} over goal.`, detail: `${formatMoney(month.paidCents)} spent ${togo}.` };
  if (month.toComeCents <= 0) return [now];
  const off = goalCents - month.expectedCents;
  if (left < 0) return [now, { tone: 'neutral', lead: `About ${formatMoney(month.expectedCents)} by ${end}.`, detail: toCome }];
  return [now, off >= 0 ? { tone: 'success', lead: `On track to finish ${formatMoney(off)} under.`, detail: toCome } : { tone: 'warning', lead: `Heading ${formatMoney(-off)} over.`, detail: toCome }];
}

/**
 * The strongest tone of goalStatus, for a glance at the month (Home's Budget
 * shortcut and space): red only once paid passes the goal, amber while the
 * month is heading over, green otherwise. Neutral without a goal.
 */
export function goalTone(month: CostMonth, goalCents: number | null, today: Date = new Date()): GoalStatusLine['tone'] {
  const tones = goalStatus(month, goalCents, today).map((l) => l.tone);
  if (tones.includes('danger')) return 'danger';
  if (tones.includes('warning')) return 'warning';
  if (tones.includes('success')) return 'success';
  return 'neutral';
}

/**
 * Pop chart (audit pick charts B): at most three colours. The two biggest
 * categories across the shown bars keep their own colour, everything else
 * folds into one "Everything else" segment. Returns the kept categories and
 * each bar's folded segments (biggest first, then the rest).
 */
export function foldBarCategories(
  bars: { segments: BarSegment[] }[],
  keep = 2
): { kept: (CostCategory | null)[]; bars: { category: CostCategory | null | 'rest'; cents: number }[][] } {
  const totals = new Map<CostCategory | null, number>();
  for (const b of bars) for (const s of b.segments) totals.set(s.category, (totals.get(s.category) ?? 0) + s.cents);
  const kept = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, keep).map(([c]) => c);
  return {
    kept,
    bars: bars.map((b) => {
      const sums = new Map<CostCategory | null | 'rest', number>();
      for (const s of b.segments) {
        const k = kept.includes(s.category) ? s.category : 'rest';
        sums.set(k, (sums.get(k) ?? 0) + s.cents);
      }
      return [...kept, 'rest' as const].filter((k) => (sums.get(k) ?? 0) > 0).map((k) => ({ category: k, cents: sums.get(k)! }));
    }),
  };
}

/** Where a line comes from, said by its small icon. */
export const COST_SOURCE_LABEL: Record<string, string> = { up: 'From your bank', csv: 'From a file', manual: 'Added by hand' };

/** A line that comes back: a recurring cost, or one added by hand with a cadence. */
export function costLineRepeats(l: Pick<CostMonthLine, 'kind' | 'item'>): boolean {
  return l.kind === 'recurring' || (!!l.item && l.kind === 'cost' && l.item.cadence !== 'one_off');
}

/** The month bar's scale: how far along it `cents` sits, against the goal or what the month should end at. */
export function monthMeterShare(month: Pick<CostMonth, 'expectedCents'>, goalCents: number | null): (cents: number) => `${number}%` {
  const max = Math.max(goalCents ?? 0, month.expectedCents, 1);
  return (cents) => `${Math.min(100, (cents / max) * 100)}%`;
}

export interface MonthChartInput {
  months: CostMonth[];
  goalCents: number | null;
  /** Show this category alone (costCategoryKey). */
  focus: string | null;
  height: number;
  /** Pop: at most three colours, named in a legend. */
  fold: boolean;
}

/** The chart of the months on both apps: the bars, their heights and what the legend names. */
export function monthChart({ months, goalCents, focus, height, fold }: MonthChartInput) {
  const ranks = lineRanks(months, focus);
  const bars = months.map((m) => monthBar(m, focus, ranks));
  const max = Math.max(focus ? 0 : goalCents ?? 0, ...bars.map((b) => Math.max(b.paid, b.drawn) + b.toCome), 1);
  return {
    bars,
    heightOf: (cents: number) => Math.round((cents / max) * height),
    /** The name of the category shown alone. */
    focusLabel: focus ? costCategoryLabel(focus === 'none' ? null : (focus as CostCategory)) : null,
    folded: fold && !focus ? foldBarCategories(bars) : null,
  };
}
