// Occasions as a year and a party of people (Guy's pick B, 2026-12-04): four
// headline numbers, the year as a ribbon with every occasion on its day, and
// a card per person with what is coming, budget used, gifts and wishlist.
// Both apps render these; the maths lives here. Your own day never shows its
// ideas (isOwnOccasion), the same rule as the focus block.

import type { ScreenPanel } from '../../screen-panels';
import { daysBetweenISO } from '../../date-utils';
import { compareStrings } from '../../sort';
import {
  isGiftSettled,
  isOwnOccasion,
  nextOccasionDay,
  occasionSpend,
  personName,
  takenBy,
  type GiftIdea,
  type GiftIdeaStatus,
  type MemberProfileMap,
  type Occasion,
  type WishlistItem,
} from './occasions';

/** The Occasions screen's panels. The focus, list and wishlists always show. */
export const OCCASIONS_PANELS: ScreenPanel[] = [
  { id: 'kpis', label: 'Headline numbers' },
  { id: 'year', label: 'The year' },
  { id: 'people', label: 'People' },
  { id: 'list', label: 'Occasions and wishlists', keep: true },
];

/** "Coming up" for the headline numbers. */
export const OCCASIONS_SOON_DAYS = 60;

interface Upcoming {
  occasion: Occasion;
  day: string;
  days: number;
}

function upcoming(occasions: readonly Occasion[], today: string, within: number): Upcoming[] {
  const out: Upcoming[] = [];
  for (const o of occasions) {
    if (o.deleted) continue;
    const day = nextOccasionDay(o, today);
    if (!day) continue;
    const days = daysBetweenISO(today, day);
    if (days <= within) out.push({ occasion: o, day, days });
  }
  return out.sort((a, b) => a.days - b.days || compareStrings(a.occasion.title, b.occasion.title));
}

export interface OccasionsKpis {
  soon: number;
  /** Of `soon`, how many fall in the next 30 days. */
  thisMonth: number;
  /** Bought or booked across the next 30 days, against their budgets (null when none has one). */
  spentCents: number;
  budgetCents: number | null;
  /** Upcoming occasions (not your own) with nothing bought or booked yet. */
  noGift: Occasion[];
  /** Other people's wishlist items nobody has taken. */
  openWishes: number;
}

export function occasionsKpis(input: { occasions: readonly Occasion[]; ideas: readonly GiftIdea[]; wishlist: readonly WishlistItem[]; me: string | null; today: string }): OccasionsKpis {
  const { occasions, ideas, wishlist, me, today } = input;
  const soon = upcoming(occasions, today, OCCASIONS_SOON_DAYS);
  const month = soon.filter((u) => u.days <= 30);
  let spentCents = 0;
  let budget = 0;
  let anyBudget = false;
  for (const u of month) {
    const own = ideas.filter((i) => !i.deleted && i.occasion_id === u.occasion.id);
    spentCents += occasionSpend(own).spent;
    if (u.occasion.budget_cents != null) {
      anyBudget = true;
      budget += u.occasion.budget_cents;
    }
  }
  const noGift = soon
    .filter((u) => !isOwnOccasion(u.occasion, me))
    .filter((u) => !ideas.some((i) => !i.deleted && i.occasion_id === u.occasion.id && isGiftSettled(i)))
    .map((u) => u.occasion);
  const openWishes = wishlist.filter((w) => !w.deleted && w.user_id !== me && !takenBy(w, ideas as GiftIdea[])).length;
  return { soon: soon.length, thisMonth: month.length, spentCents, budgetCents: anyBudget ? budget : null, noGift, openWishes };
}

export interface RibbonMark {
  occasion: Occasion;
  day: string;
  /** 0 to 1 along the next 12 months, from the first of this month. */
  at: number;
  next: boolean;
  /** Whether it gets a name over it: the next one, then any far enough from the last named one. */
  named: boolean;
}

/** How far apart (as a share of the year) two named marks sit, so names never overlap. */
const RIBBON_NAME_GAP = 0.15;

/** Every occasion in the next 12 months on a line that starts at the first of this month. */
export function occasionsRibbon(occasions: readonly Occasion[], today: string): { marks: RibbonMark[]; months: number[] } {
  const [y, m] = today.split('-').map(Number);
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const end = `${y + 1}-${String(m).padStart(2, '0')}-01`;
  const span = daysBetweenISO(start, end);
  const list = upcoming(occasions, today, daysBetweenISO(today, end) - 1);
  let lastNamed = -1;
  const marks = list.map((u, i) => {
    const at = daysBetweenISO(start, u.day) / span;
    const named = i === 0 || at - lastNamed >= RIBBON_NAME_GAP;
    if (named) lastNamed = at;
    return { occasion: u.occasion, day: u.day, at, next: i === 0, named };
  });
  const months = Array.from({ length: 12 }, (_, i) => ((m - 1 + i) % 12) + 1);
  return { marks, months };
}

export interface PersonCard {
  key: string;
  name: string;
  /** The member, when it is someone in the household. */
  userId: string | null;
  occasion: Occasion;
  day: string;
  days: number;
  own: boolean;
  spentCents: number;
  budgetCents: number | null;
  /** Gifts for that occasion, settled first. Empty on your own day. */
  gifts: { title: string; status: GiftIdeaStatus }[];
  /** Their wishlist items nobody has taken; null for someone outside the household. */
  wishes: number | null;
}

/** One card per person with an occasion in the next 12 months, soonest first. Holidays with nobody named use their title. */
export function occasionPeople(input: {
  occasions: readonly Occasion[];
  ideas: readonly GiftIdea[];
  wishlist: readonly WishlistItem[];
  me: string | null;
  profiles: MemberProfileMap;
  today: string;
  limit?: number;
}): PersonCard[] {
  const { occasions, ideas, wishlist, me, profiles, today, limit = 6 } = input;
  const seen = new Set<string>();
  const cards: PersonCard[] = [];
  for (const u of upcoming(occasions, today, 365)) {
    const o = u.occasion;
    const name = personName({ userId: o.person_id, name: o.person_name }, profiles) ?? o.title;
    const key = o.person_id ?? `name:${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const own = isOwnOccasion(o, me);
    const mine = own ? [] : ideas.filter((i) => !i.deleted && i.occasion_id === o.id);
    const rank = (s: GiftIdeaStatus) => (s === 'bought' || s === 'booked' ? 0 : s === 'watching' ? 1 : 2);
    cards.push({
      key,
      name: own ? 'You' : name,
      userId: o.person_id,
      occasion: o,
      day: u.day,
      days: u.days,
      own,
      spentCents: occasionSpend(mine).spent,
      budgetCents: o.budget_cents,
      gifts: [...mine].sort((a, b) => rank(a.status) - rank(b.status)).map((i) => ({ title: i.title, status: i.status })),
      wishes: o.person_id ? wishlist.filter((w) => !w.deleted && w.user_id === o.person_id && !takenBy(w, ideas as GiftIdea[])).length : null,
    });
    if (cards.length >= limit) break;
  }
  return cards;
}

/** "in 9 days", "tomorrow", "today". */
export function inDaysLabel(days: number): string {
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}
