// Rewards: the wallet as an inventory (Guy's pick A, 2026-12-04). Each card
// shows its stats under the face (best perk, live perks, kinds of shop), two
// headline numbers sit over the wallet, and a side panel names the card to use
// at each kind of shop. Both apps render these; the maths lives here.

import type { LoyaltyCard } from '../../types';
import type { ScreenPanel } from '../../screen-panels';
import { daysBetweenISO } from '../../date-utils';
import { compareStrings } from '../../sort';
import { comparePerks, perkIsLive, type RewardPartner, type RewardPerk, type RewardScheme } from './rewards';

/** The Rewards screen's panels. The wallet always shows; the rest can be hidden or moved. */
export const REWARDS_PANELS: ScreenPanel[] = [
  { id: 'kpis', label: 'Headline numbers' },
  { id: 'wallet', label: 'Wallet', keep: true },
  { id: 'best', label: 'Best card for each shop' },
];

/** A card or perk running out within this many days gets flagged. */
export const REWARDS_SOON_DAYS = 30;

export interface WalletItemStats {
  /** The best live perk, with where it works ("4c off a litre", "Ampol"). */
  best: { title: string; where: string | null } | null;
  livePerks: number;
  /** Kinds of shop the scheme's stores cover, most stores first. */
  shops: string[];
  /** Days until one of its perks ends, when within REWARDS_SOON_DAYS. The face already says when the card expires. */
  perkEndsInDays: number | null;
}

function shopKinds(partners: RewardPartner[]): string[] {
  const counts = new Map<string, number>();
  for (const p of partners) {
    const kind = p.category?.trim();
    if (!kind || p.deleted) continue;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || compareStrings(a[0], b[0])).map(([k]) => k);
}

/** One wallet card's stat lines. */
export function walletItemStats(
  scheme: Pick<RewardScheme, 'id'> | null,
  partners: RewardPartner[],
  perks: RewardPerk[],
  today: string,
): WalletItemStats {
  if (!scheme) return { best: null, livePerks: 0, shops: [], perkEndsInDays: null };
  const own = partners.filter((p) => !p.deleted && p.scheme_id === scheme.id);
  const live = perks.filter((p) => !p.deleted && p.scheme_id === scheme.id && perkIsLive(p, today)).sort(comparePerks);
  const top = live[0];
  const where = top ? (top.partner_id ? (own.find((p) => p.id === top.partner_id)?.name ?? null) : null) : null;
  const ends = live.map((p) => endsIn(p.valid_until, today)).filter((d): d is number => d != null);
  return {
    best: top ? { title: top.title, where } : null,
    livePerks: live.length,
    shops: shopKinds(own),
    perkEndsInDays: ends.length ? Math.min(...ends) : null,
  };
}

function endsIn(date: string | null | undefined, today: string): number | null {
  if (!date) return null;
  const left = daysBetweenISO(today, date);
  return left >= 0 && left <= REWARDS_SOON_DAYS ? left : null;
}

/** A perk with where it works: "5% off at Woolworths", without repeating a store the title already names. */
export function perkAtStore(title: string, store: string | null): string {
  if (!store || title.toLowerCase().includes(store.toLowerCase())) return title;
  return `${title} at ${store}`;
}

/** "ends today", "ends tomorrow", "ends in 12 days". */
export function endsInLabel(days: number): string {
  return days === 0 ? 'ends today' : days === 1 ? 'ends tomorrow' : `ends in ${days} days`;
}

export interface BestForShop {
  shop: string;
  /** The scheme to use there, or null when only schemes with no card cover it. */
  scheme: RewardScheme | null;
  /** Its best live perk at a store of this kind (or a scheme-wide one). */
  perk: RewardPerk | null;
  /** A store of this kind the scheme lists, for the caption. */
  store: string | null;
}

/**
 * The card to use at each kind of shop, from the stores' kinds. A scheme the
 * household holds a card for wins over one it doesn't; then the better perk.
 * Kinds only schemes without a card reach show with no scheme, as a gap.
 * Stores with no kind are left out: they still answer the store search.
 */
export function bestCardByShop(input: {
  cards: LoyaltyCard[];
  schemes: RewardScheme[];
  partners: RewardPartner[];
  perks: RewardPerk[];
  today: string;
}): BestForShop[] {
  const { cards, schemes, partners, perks, today } = input;
  const held = new Set(cards.filter((c) => !c.deleted && c.scheme_id).map((c) => c.scheme_id as string));
  const live = schemes.filter((s) => !s.deleted);
  const kinds = shopKinds(partners.filter((p) => live.some((s) => s.id === p.scheme_id)));
  const rows: BestForShop[] = [];
  for (const shop of kinds) {
    let pick: { scheme: RewardScheme; perk: RewardPerk | null; store: string; stores: number } | null = null;
    for (const scheme of live) {
      if (!held.has(scheme.id)) continue;
      const stores = partners.filter((p) => !p.deleted && p.scheme_id === scheme.id && p.category?.trim() === shop);
      if (!stores.length) continue;
      const ids = new Set(stores.map((p) => p.id));
      const best =
        perks
          .filter((p) => !p.deleted && p.scheme_id === scheme.id && perkIsLive(p, today) && (p.partner_id === null || ids.has(p.partner_id)))
          .sort(comparePerks)[0] ?? null;
      const store = (best?.partner_id && stores.find((p) => p.id === best.partner_id)?.name) || stores[0].name;
      // A perk wins; then the better perk; with no perk on either, the card that works at more of these shops.
      const better =
        !pick ||
        (best && !pick.perk) ||
        (best && pick.perk && comparePerks(best, pick.perk) < 0) ||
        (!best && !pick.perk && (stores.length > pick.stores || (stores.length === pick.stores && compareStrings(scheme.name, pick.scheme.name) < 0)));
      if (better) pick = { scheme, perk: best, store, stores: stores.length };
    }
    rows.push(pick ? { shop, scheme: pick.scheme, perk: pick.perk, store: pick.store } : { shop, scheme: null, perk: null, store: null });
  }
  // Kinds with a card first, in store-count order; gaps last.
  return [...rows.filter((r) => r.scheme), ...rows.filter((r) => !r.scheme)];
}

export interface RewardsKpis {
  livePerks: number;
  /** Live perks ending within REWARDS_SOON_DAYS. */
  endingPerks: number;
  /** The soonest card or perk to run out, within REWARDS_SOON_DAYS. */
  next: { name: string; days: number; what: 'card' | 'perk' } | null;
}

/** The two headline numbers over the wallet: live perks, and what runs out next. */
export function rewardsKpis(input: {
  cards: LoyaltyCard[];
  schemes: RewardScheme[];
  perks: RewardPerk[];
  today: string;
  cardName: (card: LoyaltyCard) => string;
}): RewardsKpis {
  const { cards, schemes, perks, today, cardName } = input;
  const schemeIds = new Set(schemes.filter((s) => !s.deleted).map((s) => s.id));
  const live = perks.filter((p) => !p.deleted && schemeIds.has(p.scheme_id) && perkIsLive(p, today));
  let next: RewardsKpis['next'] = null;
  for (const c of cards) {
    if (c.deleted) continue;
    const d = endsIn(c.expires_on, today);
    if (d != null && (!next || d < next.days)) next = { name: cardName(c), days: d, what: 'card' };
  }
  let endingPerks = 0;
  for (const p of live) {
    const d = endsIn(p.valid_until, today);
    if (d == null) continue;
    endingPerks++;
    if (!next || d < next.days) next = { name: p.title, days: d, what: 'perk' };
  }
  return { livePerks: live.length, endingPerks, next };
}
