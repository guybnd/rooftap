// Pop Home's chips under the Now card (round 4 pick G + tiles A2, HOUP-885):
// Budget, Bills and Groceries, two lines each, in their own colours, equal in
// height. A tap switches the list below them; the card and the bar stay.
// Values: the pick page's mock (design/home-top-tidy/src/mocks.mjs `tilesA2`,
// live.html `.gx .chip.sel`).
import { daysUntilLabel } from './hero';
import type { UpcomingBill } from './home/hero-modules';
import { formatMoney } from './money-format';
import { formatDate } from './locale';
import { POP_INK, VAPOR } from './pop-theme';

export type HomeChipKey = 'budgetPulse' | 'billsDue' | 'shoppingList';

/** The chips' look, from the mock. */
export const POP_HOME_CHIP = {
  /** Between the chips, and above the row (under the card's Back / Next row). */
  gap: 10,
  topGap: 16,
  pad: { x: 11, y: 10 },
  minHeight: 84,
  /** Between the head, the value, the second line and the bar. */
  inner: 6,
  radius: 16,
  line: 2.5,
  /** The hard drop in the chip's own deep shade. */
  drop: { x: 4, y: 5 },
  head: { px: 12, weight: '600', track: 0.12, iconPx: 14, iconStroke: 2.2, gap: 5 },
  value: { px: 16, weight: '600', lineHeight: 1.15 },
  sub: { px: 12.5, weight: '500', opacity: 0.75, lineHeight: 1.25, lines: 2 },
  bar: { height: 10, line: 2, fill: '#CDF24A' },
  /** Over budget (core goalTone 'danger'): the value and the bar turn the mock's late red. */
  danger: { ink: '#C2334A', fill: '#FF5B6E' },
  /** Picked: pressed onto its drop with a ring around it. */
  selected: { dx: 3, dy: 4, ring: 3, ringGap: 2 },
  colour: {
    budgetPulse: { fill: '#FFE566', shade: '#B39A1F' },
    billsDue: { fill: '#FFB38A', shade: '#B4572A' },
    shoppingList: { fill: '#8EE6C4', shade: '#2A7457' },
  } satisfies Record<HomeChipKey, { fill: string; shade: string }>,
  ink: POP_INK,
  /** The mock drew day only: at night the chips take Vapor's ink for the line and ring. */
  nightInk: VAPOR.ink,
} as const;

export interface HomeChipLines {
  value: string;
  /** Kept whole at the value's end while a long value truncates ("today" after a bill's name). */
  valueEnd?: string;
  sub: string;
}

/** "Sat 19", or "today" / "tomorrow" close by. */
function whenLabel(days: number, now: Date): string {
  if (days <= 1) return daysUntilLabel(days);
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `on ${formatDate(at, { weekday: 'short', day: 'numeric' })}`;
}

/** Past this many characters "name day" no longer fits a chip's value line: the day moves to the second line. */
const BILLS_VALUE_FITS = 14;

/** Bills: the next one by name ("Gym today"), then the one after with its amount ("Rent $4,563 on Sat 19"). */
export function homeChipBills(bills: UpcomingBill[], now: Date): HomeChipLines | null {
  const [first, second] = bills;
  if (!first) return null;
  const name = first.discountEnding ? `${first.label} deal` : first.label;
  const day = first.discountEnding ? `ends ${daysUntilLabel(first.days)}` : daysUntilLabel(first.days);
  const fits = name.length + 1 + day.length <= BILLS_VALUE_FITS;
  const after = second
    ? `${second.discountEnding ? `${second.label} deal ends` : `${second.label} ${formatMoney(second.amount)}`} ${whenLabel(second.days, now)}`
    : formatMoney(first.amount);
  if (fits) return { value: name, valueEnd: day, sub: after };
  // A long name keeps the whole line; its day leads the second line ("Tomorrow, $56").
  return { value: name, sub: `${day[0].toUpperCase()}${day.slice(1)}, ${after}` };
}

/** Groceries: "3 to buy", then the names to buy ("Capers, corn nuggets, hard cheese"). */
export function homeChipGroceries(names: string[]): HomeChipLines | null {
  if (names.length === 0) return null;
  return { value: `${names.length} to buy`, sub: names.join(', ') };
}

/** Budget: spent so far ("$2,406"), then the goal ("of $9,000 goal"). */
export function homeChipBudget(paidCents: number, budgetCents: number): HomeChipLines {
  return { value: formatMoney(paidCents), sub: `of ${formatMoney(budgetCents)} goal` };
}
