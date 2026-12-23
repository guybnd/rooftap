// What the web and phone screens of Shopper share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import { DEAL_META, hitTarget, type DealRating, type ShopperRowSummary, type ShopperWantStatus } from './shopper';
import { type ScoutWhere, SCOUT_NEED_BY_OPTIONS } from './shopper-scout';

export type PriceRange = '30' | '90' | '365';

export const PRICE_RANGES: { value: PriceRange; label: string }[] = [
  { value: '30', label: '30d' },
  { value: '90', label: '90d' },
  { value: '365', label: '1y' },
];

export const SHOPPER_TABS: { value: ShopperWantStatus; label: string }[] = [
  { value: 'watching', label: 'Watching' },
  { value: 'idea', label: 'Ideas' },
  { value: 'bought', label: 'Bought' },
];

export const SCOUT_WHERE_OPTIONS: ScoutWhere[] = ['nearby', 'online', 'secondhand'];

export type ScoutNeedBy = (typeof SCOUT_NEED_BY_OPTIONS)[number]['value'];

export const WANT_STATUS_LABEL: Record<ShopperWantStatus, string> = {
  watching: 'Watching',
  idea: 'Idea',
  bought: 'Bought',
};

export function wantPriceText(cents: number | null): string {
  return cents == null ? '' : String(cents / 100);
}

export interface ShopperLookupResult {
  offers: number;
  sources: string[];
  failed: string[];
}

export interface ShopperSourceInfo {
  id: string;
  name: string;
  capabilities: string[];
  attribution: string;
  homepage: string;
  /** The household's Settings > Shopper switch (HOUP-437). */
  enabled: boolean;
}

/** A deal rating's colour, as a class, for the price line and its words. */
export function dealToneClass(rating: DealRating | null): string {
  if (rating === 'great' || rating === 'good') return 'text-success';
  if (rating === 'wait') return 'text-warning';
  return 'text-muted-foreground';
}

/** The word a watched item's row leads with: where it stands, or how good the price is. */
export function wantStatusWord(row: ShopperRowSummary): { text: string; className: string } | null {
  const { want, verdict } = row;
  if (want.status === 'bought') return null;
  if (want.status === 'idea') return { text: 'Idea', className: 'text-muted-foreground' };
  if (want.best_cents == null) return { text: want.last_checked_at ? 'No prices found' : 'Checking', className: 'text-muted-foreground' };
  if (hitTarget(want)) return { text: 'Hit target', className: 'text-success' };
  if (!verdict.rating) return null;
  return { text: DEAL_META[verdict.rating].label, className: dealToneClass(verdict.rating) };
}
