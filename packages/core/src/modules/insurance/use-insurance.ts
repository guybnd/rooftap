'use client';

// Insurance module: the household's policies, the view both apps' screens
// draw (Hero, Now card, year ribbon, list, possible gaps) and the writes they
// make. Screens call this and render; they hold no data logic.

import { useCallback, useMemo } from 'react';
import { insurancePolicies$ } from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { todayISO } from '../../date-utils';
import {
  activePolicies,
  buildSkippedCover,
  coverGaps,
  gapsRow,
  insuranceLede,
  insuranceYearTotal,
  nextRenewal,
  renewalCard,
  renewalPatch,
  renewalRibbon,
  ribbonCaption,
  skippedCovers,
  sortPolicies,
  type CoverSuggestion,
  type InsurancePolicy,
  type InsuranceQuote,
} from './insurance';

/** `groupId` undefined opens the inert store (the module is off). `region` picks the compare sites and cover notes. */
export function useInsurance(groupId: string | undefined, currentUserId: string | null | undefined, region?: string | null) {
  const store$ = insurancePolicies$(groupId);
  useReconnectSync(store$);
  const loaded = useStoreLoaded(store$);
  // RLS already keeps another person's "Just me" policy off this device; this
  // keeps a row cached before it went private off the screen too.
  const rows = useRows(store$, (p) => !(p.private && p.created_by !== currentUserId));
  const helpers = useStoreHelpers(store$, currentUserId);
  const today = todayISO();

  const view = useMemo(() => {
    const live = activePolicies(rows);
    const card = renewalCard(rows, today);
    const next = nextRenewal(rows, today);
    const gaps = coverGaps(rows, region ?? undefined);
    return {
      policies: sortPolicies(live),
      /** The list under the Now card: every policy but the one on it. */
      rest: sortPolicies(live).filter((p) => p.id !== next?.id),
      lede: insuranceLede(rows, today),
      card,
      ribbon: renewalRibbon(rows, today),
      ribbonCaption: ribbonCaption(rows, today),
      yearTotalCents: insuranceYearTotal(rows),
      gaps,
      gapsRow: gapsRow(gaps),
      skipped: skippedCovers(rows),
    };
  }, [rows, today, region]);

  /** Adds or replaces a whole policy (the form's save). */
  const save = useCallback(
    (policy: InsurancePolicy) => {
      if (!groupId) return;
      helpers.writeRow({ ...policy, group_id: groupId });
    },
    [groupId, helpers],
  );

  const patch = useCallback((id: string, fields: Partial<InsurancePolicy>) => helpers.patchRow(id, fields), [helpers]);

  /** Renews it: the date moves on a year, the renewal price becomes the premium. */
  const renew = useCallback((policy: InsurancePolicy) => helpers.patchRow(policy.id, renewalPatch(policy, todayISO())), [helpers]);

  /** Removes the policy and returns its undo. Its Costs line is archived, its reminder goes. */
  const remove = useCallback(
    (id: string) => {
      helpers.softDeleteRow(id);
      return () => helpers.patchRow(id, { deleted: false });
    },
    [helpers],
  );

  /** "Not for us": the gap stops showing. Returns its undo. */
  const skip = useCallback(
    (cover: CoverSuggestion) => {
      if (!groupId) return () => {};
      const id = envRandomUUID();
      helpers.writeRow(buildSkippedCover({ id, groupId, cover, createdBy: currentUserId ?? null }));
      return () => helpers.softDeleteRow(id);
    },
    [groupId, currentUserId, helpers],
  );

  /** Brings a skipped cover back as a possible gap. */
  const unskip = useCallback((id: string) => helpers.softDeleteRow(id), [helpers]);

  /** Keeps a quote from comparing, newest last. */
  const logQuote = useCallback(
    (policy: InsurancePolicy, quote: InsuranceQuote) => helpers.patchRow(policy.id, { quotes: [...(policy.quotes ?? []), quote] }),
    [helpers],
  );

  const removeQuote = useCallback(
    (policy: InsurancePolicy, index: number) => helpers.patchRow(policy.id, { quotes: (policy.quotes ?? []).filter((_, i) => i !== index) }),
    [helpers],
  );

  const byId = useCallback((id: string | null | undefined) => (id ? rows.find((p) => p.id === id) ?? null : null), [rows]);

  return { loaded, rows, ...view, byId, save, patch, renew, remove, skip, unskip, logQuote, removeQuote };
}

export type InsuranceApi = ReturnType<typeof useInsurance>;
