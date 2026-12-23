'use client';

// The "To sort" card (Guy picked it with the quick moves, 2026-10-23): new
// shops this month that nobody has filed, one at a time, with the bank's
// guess as a one-tap "Yes". Saying yes (or picking another category) files
// the shop the way a move does, so it never comes back. Skip hides a shop for
// the rest of the month on this device (getStoreEnvironment().keyValue).

import { useState, useSyncExternalStore } from 'react';
import { deviceKeyValue } from '../../data/store-environment';
import { localPrefKey, onLocalPrefsPersonChange } from '../../local-prefs';
import { feel } from '../../feel';
import { formatMoney } from '../../money-format';
import { lineMeta } from './cost-month-view';
import { likelyCostCategories } from './cost-row-actions';
import { squashVendor } from './up-bank';
import type { CostMonth, CostMonthLine } from './cost-month';
import type { CostCategory } from '../../types';

export interface ShopToSort {
  line: CostMonthLine;
  /** The bank's guess, the category it sits in now; null when it has none. */
  guess: CostCategory | null;
}

/** This month's unfiled bank shops, the most money first, less the ones skipped. */
export function costShopsToSort(month: Pick<CostMonth, 'categories'>, skipped: readonly string[] = []): ShopToSort[] {
  const skip = new Set(skipped.map(squashVendor));
  const out: ShopToSort[] = [];
  for (const c of month.categories) {
    if (c.category === 'income') continue;
    for (const line of c.lines) {
      if (line.kind !== 'shop' || !line.guessed || line.source !== 'up' || !line.vendor || line.paidCents <= 0) continue;
      if (skip.has(squashVendor(line.vendor))) continue;
      out.push({ line, guess: c.category });
    }
  }
  return out.sort((a, b) => b.line.paidCents - a.line.paidCents);
}

const SKIPPED_KEY = localPrefKey('costs.sortSkipped');
const NONE: readonly string[] = [];

interface Skipped {
  month: string;
  vendors: string[];
}

let cache: Skipped | null = null;
const listeners = new Set<() => void>();

function read(): Skipped {
  if (cache) return cache;
  let stored: Skipped = { month: '', vendors: [] };
  try {
    const raw = deviceKeyValue()?.getItem(SKIPPED_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Skipped>) : null;
    if (parsed && typeof parsed.month === 'string' && Array.isArray(parsed.vendors)) stored = { month: parsed.month, vendors: parsed.vendors.filter((v) => typeof v === 'string') };
  } catch {
    // Store unavailable or unreadable: nothing skipped.
  }
  // Before the app registers its store, answer without caching.
  if (deviceKeyValue()) cache = stored;
  return stored;
}

// Someone else signed in: their own skips.
onLocalPrefsPersonChange(() => {
  cache = null;
  listeners.forEach((l) => l());
});

/** The shops skipped in `month` on this device. */
export function getSkippedShops(month: string): readonly string[] {
  const s = read();
  return s.month === month ? s.vendors : NONE;
}

/** Skips a shop until the month is over. Only one month is kept. */
export function skipShop(month: string, vendor: string): void {
  const s = read();
  const vendors = s.month === month ? s.vendors : [];
  cache = { month, vendors: vendors.includes(vendor) ? vendors : [...vendors, vendor] };
  try {
    deviceKeyValue()?.setItem(SKIPPED_KEY, JSON.stringify(cache));
  } catch {
    // Store unavailable: the skip holds for this session.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The shops skipped in `month`, re-rendering when one is skipped. */
export function useSkippedShops(month: string): readonly string[] {
  return useSyncExternalStore(subscribe, () => getSkippedShops(month), () => NONE);
}

/** The colour of each dot under the card. */
export const TO_SORT_DOT = { done: 'bg-muted-foreground', now: 'bg-foreground', next: 'bg-muted' } as const;

/** At most this many dots under the card. */
const DOTS = 6;

export interface ToSortCardProps {
  month: CostMonth;
  monthName: string;
  choices: readonly CostCategory[];
  onSort: (line: CostMonthLine, category: CostCategory) => void;
  /** Opens the full picker. `then` takes the shop off the card once one is picked. */
  onOther: (line: CostMonthLine, then: () => void) => void;
}

/** The card's shop and what to do with it, or null when every shop is sorted. */
export function useToSortCard({ month, monthName, choices, onSort, onOther }: ToSortCardProps) {
  const skipped = useSkippedShops(month.month);
  // Sorted here: gone at once, before the bank overview reads again.
  const [done, setDone] = useState<string[]>([]);
  const list = costShopsToSort(month, [...skipped, ...done]);
  if (!list.length) return null;
  const { line, guess } = list[0];
  const vendor = line.vendor ?? line.name;
  const finish = () => setDone((cur) => [...cur, squashVendor(vendor)]);
  const handled = done.length + skipped.length;
  const total = handled + list.length;
  const at = Math.min(handled, DOTS - 1);
  return {
    name: line.name,
    /** The bank's guess, for the one-tap Yes. */
    guess,
    count: list.length === 1 ? '1 new shop' : `${list.length} new shops`,
    meta: [formatMoney(line.paidCents), lineMeta(line, monthName)].filter(Boolean).join(' · '),
    /** The likely categories under the guess. */
    others: likelyCostCategories(line, guess, month, choices, guess ? 2 : 3),
    sort: (category: CostCategory) => {
      feel('commit');
      finish();
      onSort(line, category);
    },
    other: () => onOther(line, finish),
    skip: () => {
      feel('select');
      skipShop(month.month, vendor);
    },
    place: `${handled + 1} of ${total}`,
    dots: Array.from({ length: Math.min(total, DOTS) }, (_, n) => (n < at ? ('done' as const) : n === at ? ('now' as const) : ('next' as const))),
  };
}

/** For tests: forget the cached skips. */
export function resetSkippedShopsForTests(): void {
  cache = null;
}
