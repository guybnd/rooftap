'use client';

// The Shopper list on web and phone: what is watched, saved and bought, the
// Hero's count, the latest Scout searches, and the add and Scout sheets. Each
// app keeps its layout. One thing's own page is use-shopper-item.ts.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { appToast } from '../../app-toast';
import { useHouseholdCurrency } from '../../currency';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { pageReady } from '../../data/page-ready';
import { shopperPriceSnapshots$, shopperWants$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useSheetValue } from '../../hooks/use-sheet-value';
import { useToday } from '../../hooks/use-today';
import { useModules } from '../../modules-store';
import { compareStrings } from '../../sort';
import { hitTarget, isGoodNow, sortWatching, summarizeWants, type ShopperRowSummary, type ShopperWant, type ShopperWantStatus } from './shopper';
import type { createShopperApi } from './shopper-api';
import type { ScoutPrefill } from './shopper-scout';
import { useScoutRuns } from './use-scout-runs';
import { useWantActions } from './use-want-actions';

/** How many Scout searches the list shows above it. */
const RECENT_SCOUTS = 3;

const NOTHING_IN: Record<ShopperWantStatus, string> = {
  watching: 'Nothing being watched.',
  idea: 'No ideas saved.',
  bought: 'Nothing bought yet.',
};

/** One tab's rows: the best deal first, the last bought first, and ideas by name. */
export function shopperTabRows(rows: readonly ShopperRowSummary[], tab: ShopperWantStatus): ShopperRowSummary[] {
  const inTab = rows.filter((r) => r.want.status === tab);
  if (tab === 'watching') return sortWatching(inTab);
  if (tab === 'bought') return inTab.sort((a, b) => compareStrings(b.want.bought_at, a.want.bought_at));
  return inTab.sort((a, b) => compareStrings(a.want.title, b.want.title));
}

export interface ShopperPageInput {
  groupId: string | null | undefined;
  currentUserId: string | null;
  isOnline: boolean;
  api: Pick<ReturnType<typeof createShopperApi>, 'shopperSources' | 'lookupWhenSynced'>;
  /** How long a sheet takes to slide away. 0 where sheets close at once. */
  exitMs?: number;
}

export function useShopperPage({ groupId, currentUserId, isOnline, api, exitMs }: ShopperPageInput) {
  const id = groupId ?? undefined;
  const wants$ = shopperWants$(id);
  const snaps$ = shopperPriceSnapshots$(id);
  // Scout needs a server with its tables.
  const scoutOn = useModules().server('shopper.scout');
  useReconnectSync(wants$);
  useReconnectSync(snaps$);
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(wants$, currentUserId);
  const currency = useHouseholdCurrency();
  const today = useToday();
  const loaded = useStoreLoaded(wants$, snaps$);

  const wants = useRows(wants$);
  const snapshots = useRows(snaps$);
  const summaries = useMemo(() => summarizeWants(wants, snapshots, today), [wants, snapshots, today]);
  const [tab, setTab] = useState<ShopperWantStatus>('watching');
  const rows = useMemo(() => shopperTabRows(summaries, tab), [summaries, tab]);
  const actions = useWantActions({ patchRow, softDeleteRow });

  const scouts = useScoutRuns(scoutOn ? id : undefined);

  // Whether this server can look prices up at all; null while nobody knows.
  const [canSearch, setCanSearch] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isOnline) return;
    let here = true;
    api
      .shopperSources()
      .then((sources) => here && setCanSearch(sources.some((s) => s.enabled !== false && s.capabilities.includes('offers'))))
      .catch(() => here && setCanSearch(null));
    return () => {
      here = false;
    };
    // api is a stable module-level object in both apps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  const addSheet = useSheetValue<true>({ exitMs });
  const scoutSheet = useSheetValue<{ prefill: ScoutPrefill | null }>({ exitMs });
  // Another section's "Find with Scout" opens the page with a brief: it waits
  // here until Scout is known to be on.
  const [handedOver, setHandedOver] = useState<ScoutPrefill | null>(null);
  const showScout = scoutSheet.show;
  useEffect(() => {
    if (!handedOver || !scoutOn) return;
    setHandedOver(null);
    showScout({ prefill: handedOver });
  }, [handedOver, scoutOn, showScout]);

  const save = useCallback(
    (want: ShopperWant, isNew: boolean) => {
      writeRow(want);
      if (!isNew || want.status !== 'watching' || !isOnline) return;
      api
        .lookupWhenSynced(want.id)
        .then((found) => {
          if (found && found.offers === 0 && found.sources.length) appToast.message(`No prices found for ${want.title} yet.`);
        })
        .catch((err) => appToast.error(err instanceof Error ? err.message : 'Could not check prices.'));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [writeRow, isOnline],
  );

  const watching = summaries.filter((r) => r.want.status === 'watching');
  const targetsHit = watching.filter((r) => hitTarget(r.want)).length;
  const archived = scouts.archived.length;

  return {
    ready: pageReady(loaded, wants),
    currency,
    hero: {
      value: watching.filter(isGoodNow).length,
      label: 'at a good price now',
      caption: [
        `${watching.length} watching`,
        targetsHit > 0 ? `${targetsHit} hit your target` : null,
        canSearch === false ? 'prices by hand on this server' : null,
      ]
        .filter(Boolean)
        .join(' · '),
    },
    /** Nothing in any tab: the page shows its first steps. */
    empty: wants.length === 0,
    tab,
    setTab,
    rows,
    /** What an empty tab says. */
    nothingHere: NOTHING_IN[tab],
    ...actions,
    save,
    addSheet,
    scout: {
      on: scoutOn,
      recent: scouts.recent.slice(0, RECENT_SCOUTS),
      /** The Archived row's second line, or null with none. */
      archived: archived === 0 ? null : archived === 1 ? '1 search' : `${archived} searches`,
      /** Asks the server for the searches again, after a row's archive or delete. */
      refresh: scouts.refresh,
      open: () => showScout({ prefill: null }),
      /** Opens the sheet with a brief from another section. */
      openWith: setHandedOver,
      sheet: scoutSheet,
    },
  };
}
