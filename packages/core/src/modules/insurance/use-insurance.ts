'use client';

// Insurance module: the household's policies, the view both apps' screens
// draw (Hero, Now card, year ribbon, list, possible gaps) and the writes they
// make. Screens call this and render; they hold no data logic.

import { useCallback, useMemo } from 'react';
import { costItems$, insurancePolicies$ } from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { todayISO } from '../../date-utils';
import { useModules } from '../../modules-store';
import { useHouseholdCurrency } from '../../currency';
import { dialog } from '../../dialog-store';
import {
  activePolicies,
  cancelledPolicies,
  insuranceYearTotals,
  yearTotalsLabel,
  ADOPT_POLICY_FIELDS,
  EXTENDED_POLICY_FIELDS,
  adoptableCostLines,
  buildSkippedCover,
  coverGaps,
  gapsRow,
  parseMoneyInput,
  renewalCostsQuestion,
  renewalNeedsCostsAmount,
  insuranceLede,
  insuranceYearTotal,
  renewalCard,
  renewalPatch,
  renewalRibbon,
  ribbonCaption,
  skippedCovers,
  sortPolicies,
  type CoverSuggestion,
  type InsurancePolicy,
  type InsuranceQuote,
  type InsuranceStatus,
} from './insurance';
import { insuranceCostLede, insuranceKpis, monthlyOutgoings, policyTimeline, spendByKind } from './dashboard';
import { visibleTo } from '../../privacy';
import { useToday } from '../../hooks/use-today';

/** `groupId` undefined opens the inert store (the module is off). `region` picks the compare sites and cover notes. */
export function useInsurance(groupId: string | undefined, currentUserId: string | null | undefined, region?: string | null) {
  const store$ = insurancePolicies$(groupId);
  useReconnectSync(store$);
  const loaded = useStoreLoaded(store$);
  // RLS already keeps another person's "Just me" policy off this device; this
  // keeps a row cached before it went private off the screen too.
  const rows = useRows(store$, visibleTo('insurance_policies', currentUserId));
  const helpers = useStoreHelpers(store$, currentUserId);
  const today = useToday();
  // Country, currency, review statuses and who it covers need
  // 20261130030000_insurance_two_countries; an older server gets none of them.
  const extended = useModules().server('insurance.two-countries');
  // The household's currency: a policy with no currency of its own is in it.
  const home = useHouseholdCurrency();
  // A policy can take over a Costs line the household already has (20261204080000).
  const canAdopt = useModules().server('insurance.adopt-cost-line');
  const costsOn = useModules().feature('insurance.costs');
  const costLines$ = costItems$(costsOn && canAdopt ? groupId : undefined);
  const costLines = useRows(costLines$);

  const view = useMemo(() => {
    const live = activePolicies(rows);
    const card = renewalCard(rows, home, today);
    const gaps = coverGaps(rows, region ?? undefined);
    return {
      policies: sortPolicies(live),
      /** Every held policy, the one on the Now card too: a line that counts in the totals is never hidden. */
      rest: sortPolicies(live),
      lede: insuranceLede(rows, home, today),
      card,
      ribbon: renewalRibbon(rows, home, today),
      ribbonCaption: ribbonCaption(rows, home, today),
      yearTotalCents: insuranceYearTotal(rows, home),
      /** A year of premiums per currency, never added across currencies. */
      yearTotals: insuranceYearTotals(rows, home),
      yearTotalsLabel: yearTotalsLabel(rows, home),
      /** Cancelled policies, kept as history. */
      history: cancelledPolicies(rows),
      gaps,
      gapsRow: gapsRow(gaps),
      skipped: skippedCovers(rows),
      /** The dashboard (Guy's pick 2026-12-04): a year on cover as the Hero, headline numbers, each month's outgoings, the 12-month timeline. */
      costLede: insuranceCostLede(rows, home),
      kpis: insuranceKpis(rows, home),
      outgoings: monthlyOutgoings(rows, home, today),
      timeline: policyTimeline(rows, today),
      spend: spendByKind(rows, home),
    };
  }, [rows, today, region, home]);

  /** Adds or replaces a whole policy (the form's save). */
  const save = useCallback(
    (policy: InsurancePolicy) => {
      if (!groupId) return;
      const row: Partial<InsurancePolicy> = { ...policy, group_id: groupId };
      if (!extended) {
        for (const k of EXTENDED_POLICY_FIELDS) delete row[k];
        if (row.status !== 'skipped') row.status = 'active';
        if (row.premium_period !== 'month') row.premium_period = 'year';
      }
      if (!canAdopt) for (const k of ADOPT_POLICY_FIELDS) delete row[k];
      helpers.writeRow(row as InsurancePolicy);
    },
    [groupId, helpers, extended, canAdopt],
  );

  /** Moves a policy to a review answer: active, to check, cancelling or cancelled. */
  const setStatus = useCallback((id: string, status: InsuranceStatus) => helpers.patchRow(id, { status }), [helpers]);

  const patch = useCallback((id: string, fields: Partial<InsurancePolicy>) => helpers.patchRow(id, fields), [helpers]);

  /**
   * Renews it: the date moves on a year, the renewal price becomes the premium.
   * In another currency it first asks for the new amount in Costs. Cancel
   * leaves the policy as it was.
   */
  const renew = useCallback(
    async (policy: InsurancePolicy) => {
      const fields = renewalPatch(policy, todayISO());
      if (costsOn && renewalNeedsCostsAmount(policy, home)) {
        const answer = await dialog.prompt(renewalCostsQuestion(policy, home));
        if (answer === null) return;
        fields.costs_cents = parseMoneyInput(answer) ?? policy.costs_cents;
      }
      helpers.patchRow(policy.id, fields);
    },
    [helpers, home, costsOn],
  );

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

  /** Costs lines this policy could take over, likely matches first. Empty when Costs is off or the server predates it. */
  const adoptable = useCallback(
    (policy: Pick<InsurancePolicy, 'id' | 'provider' | 'title'>) => (costsOn && canAdopt ? adoptableCostLines(policy, costLines, rows) : []),
    [costsOn, canAdopt, costLines, rows],
  );

  const byId = useCallback((id: string | null | undefined) => (id ? rows.find((p) => p.id === id) ?? null : null), [rows]);

  return { loaded, rows, extended, home, canAdopt: costsOn && canAdopt, ...view, adoptable, byId, save, patch, renew, setStatus, remove, skip, unskip, logQuote, removeQuote };
}

export type InsuranceApi = ReturnType<typeof useInsurance>;
