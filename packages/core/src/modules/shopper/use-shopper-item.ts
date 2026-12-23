'use client';

// One Shopper item's page on web and phone: the cheapest price and how good a
// deal it is, the price history, every store's price, the deals people shared,
// and Plan to buy (a to-do and a planned cost, each only while its module is
// on). Each app keeps its layout. The list is use-shopper-page.ts.

import { useEffect, useMemo, useState } from 'react';
import { use$ } from '@legendapp/state/react';
import { appToast } from '../../app-toast';
import { useHouseholdCurrency } from '../../currency';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { pageReady } from '../../data/page-ready';
import { envRandomUUID } from '../../data/store-environment';
import { costItems$, householdTasks$, shopperOffers$, shopperPriceSnapshots$, shopperWants$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreAnswered } from '../../data/use-store-loaded';
import { useSheetValue } from '../../hooks/use-sheet-value';
import { useToday } from '../../hooks/use-today';
import { useModules } from '../../modules-store';
import { formatMoney, parsePriceInput } from '../../money-format';
import { timeAgo } from '../../relative-time';
import { syncedGroupId } from '../../store-modules';
import {
  buildPlanToBuyCost,
  buildPlanToBuyTask,
  dailyLows,
  dealVerdict,
  DEAL_WINDOW_DAYS,
  formatDistance,
  hitTarget,
  isWantStale,
  priceWindow,
  sortOffers,
  usualRange,
  verdictCaption,
  type ShopperOffer,
  type ShopperWant,
} from './shopper';
import type { createShopperApi } from './shopper-api';
import { dealToneClass, type PriceRange, type ShopperSourceInfo } from './shopper-parts';
import type { SourceDeal } from './shopper-sources';
import { useWantActions } from './use-want-actions';

type Deal = SourceDeal & { source: string };

export interface ShopperItemInput {
  /** The item's id, from the route. */
  id: string;
  groupId: string | null | undefined;
  currentUserId: string | null;
  isOnline: boolean;
  api: Pick<ReturnType<typeof createShopperApi>, 'shopperSources' | 'lookupWhenSynced' | 'wantDeals' | 'addManualPrice' | 'removeManualPrice'>;
  /** Goes back to the list, once the item is deleted. */
  leave: () => void;
  /** How long the edit sheet takes to slide away. 0 where sheets close at once. */
  exitMs?: number;
}

/** One store's price in the list, as its row draws it. */
export interface ShopperOfferRow {
  offer: ShopperOffer;
  meta: string;
  price: string;
  /** Only a price typed in by hand can go. */
  onRemove?: () => void;
}

/** The words under a store's name: how far it is, its stock, and who added the price. */
export function offerMeta(offer: Pick<ShopperOffer, 'distance_m' | 'in_stock' | 'source_id'>): string {
  return [
    formatDistance(offer.distance_m),
    offer.in_stock === true ? 'in stock' : offer.in_stock === false ? 'out of stock' : null,
    offer.source_id === 'manual' ? 'added by you' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function useShopperItem({ id, groupId, currentUserId, isOnline, api, leave, exitMs }: ShopperItemInput) {
  const group = groupId ?? undefined;
  const modules = useModules();
  const tasksLinked = modules.feature('shopper.tasks');
  const costsLinked = modules.feature('shopper.costs');
  const wants$ = shopperWants$(group);
  const offers$ = shopperOffers$(group);
  const snaps$ = shopperPriceSnapshots$(group);
  const tasks$ = householdTasks$(tasksLinked ? syncedGroupId(householdTasks$, group, modules.enabled) : undefined);
  const costs$ = costItems$(costsLinked ? syncedGroupId(costItems$, group, modules.enabled) : undefined);
  useReconnectSync(wants$);
  useReconnectSync(offers$);
  useReconnectSync(snaps$);
  const { writeRow: writeWant, patchRow, softDeleteRow } = useStoreHelpers(wants$, currentUserId);
  const { writeRow: writeTask } = useStoreHelpers(tasks$, currentUserId);
  const { writeRow: writeCost } = useStoreHelpers(costs$, currentUserId);
  const actions = useWantActions({ patchRow, softDeleteRow });
  const currency = useHouseholdCurrency();
  const today = useToday();

  const want = use$(() => {
    const row = wants$.get()?.[id];
    return row && !row.deleted ? (row as ShopperWant) : null;
  });
  const answered = useStoreAnswered(wants$);
  const offers = useRows(offers$, (o) => o.want_id === id);
  const snapshots = useRows(snaps$, (s) => s.want_id === id);

  const bestCents = want?.best_cents ?? null;
  const allDays = useMemo(() => dailyLows(snapshots), [snapshots]);
  const verdict = useMemo(() => dealVerdict(bestCents, allDays, today), [bestCents, allDays, today]);
  const sorted = useMemo(() => sortOffers(offers), [offers]);
  const [range, setRange] = useState<PriceRange>('90');
  const series = useMemo(() => priceWindow(allDays, today, Number(range)), [allDays, today, range]);

  const [checking, setChecking] = useState(false);
  /** `quiet`: the page's own check on opening says nothing. */
  const check = async (quiet = false) => {
    if (!want || checking) return;
    setChecking(true);
    try {
      const found = await api.lookupWhenSynced(want.id);
      if (quiet || !found) return;
      if (found.failed.length) appToast.error(`${found.failed.join(', ')} didn't answer. Try again later.`);
      else appToast.message(found.offers ? `Found ${found.offers} price${found.offers === 1 ? '' : 's'}.` : 'No prices found this time.');
    } catch (err) {
      if (!quiet) appToast.error(err instanceof Error ? err.message : 'Could not check prices.');
    } finally {
      setChecking(false);
    }
  };

  // Opening an item whose last check is stale checks it again, once.
  const wantId = want?.id;
  const stale = !!want && want.status === 'watching' && isWantStale(want);
  useEffect(() => {
    if (wantId && stale && isOnline) void check(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantId, isOnline]);

  const [deals, setDeals] = useState<Deal[]>([]);
  const [sources, setSources] = useState<ShopperSourceInfo[]>([]);
  useEffect(() => {
    if (!wantId || !isOnline) return;
    let here = true;
    api.wantDeals(wantId).then((found) => here && setDeals(found)).catch(() => here && setDeals([]));
    api.shopperSources().then((found) => here && setSources(found)).catch(() => here && setSources([]));
    return () => {
      here = false;
    };
    // api is a stable module-level object in both apps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantId, isOnline]);

  const editSheet = useSheetValue<true>({ exitMs });
  const [priceFormOpen, setPriceFormOpen] = useState(false);

  const best = sorted[0] ?? null;
  const bought = want?.status === 'bought';
  const canPlan = (tasksLinked || costsLinked) && !bought;

  const planToBuy = () => {
    if (!want) return;
    const made: string[] = [];
    if (tasksLinked) {
      const priceLabel = best ? `${formatMoney(best.price_cents, { currency })} at ${best.store}` : null;
      writeTask(buildPlanToBuyTask({ id: envRandomUUID(), want, offer: best, priceLabel }));
      made.push('a to-do');
    }
    if (costsLinked) {
      writeCost(buildPlanToBuyCost({ id: envRandomUUID(), want, offer: best }));
      made.push('a planned cost');
    }
    appToast.success(`Added ${made.join(' and ')}.`);
  };
  const markBought = () => want && actions.setBought(want, true);
  const edit = () => editSheet.show(true);
  const removePrice = async (offerId: string) => {
    try {
      await api.removeManualPrice(id, offerId);
    } catch (err) {
      appToast.error(err instanceof Error ? err.message : 'Could not remove the price.');
    }
  };

  const credits = [...new Set(offers.map((o) => (o.source_id === 'manual' ? 'added by you' : (sources.find((s) => s.id === o.source_id)?.attribution ?? o.source_id))))];
  const checkedAgo = timeAgo(want?.last_checked_at);

  return {
    /** The item, or null when it is gone. `ready` says whether that is certain. */
    want,
    ready: pageReady(answered, want),
    currency,
    hero: {
      value: bestCents != null ? formatMoney(bestCents, { currency }) : '–',
      label: bought ? 'last price seen' : best?.distance_m != null ? 'cheapest nearby' : 'cheapest',
      caption: bestCents != null ? undefined : checking ? 'Checking prices…' : want?.last_checked_at ? 'No prices found yet' : 'Not checked yet',
    },
    /** How good the price is, with its colour as a class. */
    verdictLine:
      want && bestCents != null
        ? {
            text: `${verdictCaption(verdict, want)}${verdict.isLow && verdict.rating ? ` · ${DEAL_WINDOW_DAYS}-day low` : ''}`,
            className: hitTarget(want) ? 'text-success' : dealToneClass(verdict.rating),
          }
        : null,
    history: { range, setRange, chart: { series, usual: usualRange(verdict.stats), rating: verdict.rating, currency } },
    check: { run: () => void check(), busy: checking, canRun: isOnline && !bought },
    offers: sorted.map((offer): ShopperOfferRow => ({
      offer,
      meta: offerMeta(offer),
      price: formatMoney(offer.price_cents, { currency }),
      onRemove: offer.source_id === 'manual' ? () => void removePrice(offer.id) : undefined,
    })),
    /** What the list says with no prices. */
    nothingFound: checking ? 'Looking for prices…' : 'No prices yet. Add one you found, or check again later.',
    /** Where the prices are from and when they were checked. */
    sourcesLine: [credits.length ? `Prices from ${credits.join(', ')}` : null, checkedAgo ? `checked ${checkedAgo.toLowerCase()}` : null].filter(Boolean).join(' · '),
    priceForm: {
      open: priceFormOpen,
      toggle: () => setPriceFormOpen((v) => !v),
      form: {
        currency,
        disabled: !isOnline,
        onSubmit: async (store: string, price_cents: number, url: string | null) => {
          try {
            await api.addManualPrice({ wantId: id, store, price_cents, url });
            setPriceFormOpen(false);
          } catch (err) {
            appToast.error(err instanceof Error ? err.message : 'Could not save the price.');
          }
        },
      },
    },
    deals,
    /** The two buttons at the end; null once it is bought. */
    buttons: bought
      ? null
      : {
          second: canPlan ? { label: 'Mark bought', run: markBought } : { label: 'Set an alert', run: edit },
          main: canPlan ? { label: 'Plan to buy', run: planToBuy } : { label: 'Mark bought', run: markBought },
        },
    edit,
    editSheet,
    save: (next: ShopperWant) => writeWant(next),
    remove: (gone: ShopperWant) => {
      softDeleteRow(gone.id);
      leave();
    },
  };
}

export interface ManualPriceFormProps {
  currency: string;
  disabled: boolean;
  onSubmit: (store: string, cents: number, url: string | null) => Promise<void>;
}

/** The fields of a price typed in by hand: a store, a price and an optional link. */
export function useManualPriceForm({ disabled, onSubmit }: Pick<ManualPriceFormProps, 'disabled' | 'onSubmit'>) {
  const [store, setStore] = useState('');
  const [price, setPrice] = useState('');
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const cents = parsePriceInput(price);
  const canSave = !disabled && !saving && !!store.trim() && !!cents;
  return {
    store,
    setStore,
    price,
    setPrice,
    url,
    setUrl,
    canSave,
    submit: async () => {
      if (!canSave || !cents) return;
      setSaving(true);
      await onSubmit(store.trim(), cents, url.trim() || null);
      setSaving(false);
    },
  };
}
