'use client';

// Insurance: the add and edit form's state, shared by the web and phone
// sheets so neither holds the rules. Money fields are text while typing and
// minor units once saved.

import { useState } from 'react';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { envRandomUUID } from '../../data/store-environment';
import { insurancePolicies$ } from '../../data/stores/insurance-stores';
import { toggleAssignee } from '../../assignees';
import { useHouseholdCurrency } from '../../currency';
import {
  buildPolicy,
  currencyForPolicyCountry,
  moneyInputValue,
  parseMoneyInput,
  reminderHint,
  suggestedPolicyTitle,
  DEFAULT_REMIND_DAYS,
  type InsuranceKind,
  type InsurancePeriod,
  type InsurancePolicy,
  type InsuranceStatus,
} from './insurance';
import type { InsuranceApi } from './use-insurance';

/** The reminder choices the form offers, in days before the renewal. */
export const REMIND_DAY_OPTIONS = [
  { value: '14', label: '2 weeks' },
  { value: '30', label: '30 days' },
  { value: '60', label: '60 days' },
] as const;

export function usePolicyForm(input: {
  policy?: InsurancePolicy | null;
  /** The kind a new policy starts as (a gap's "Add"). */
  kind?: InsuranceKind;
  api: Pick<InsuranceApi, 'save'> & Partial<Pick<InsuranceApi, 'adoptable' | 'canAdopt'>>;
  groupId: string;
  currentUserId: string | null;
  /** insurance.costs is on: offer the Costs switch and default it on. */
  costs: boolean;
  /** insurance.reminders is on: offer the reminder and default it on. */
  reminders: boolean;
  /** The household's region (ISO country): a policy in it stores no country. */
  region?: string | null;
}) {
  const { policy, api, groupId, currentUserId, costs, reminders } = input;
  const home = (input.region ?? '').toUpperCase();
  const homeCurrency = useHouseholdCurrency();
  // The policy as the sheet opened, to save only what was changed in it.
  const [opened] = useState(policy ?? undefined);
  const [kind, setKindRaw] = useState<InsuranceKind>(policy?.kind ?? input.kind ?? 'car');
  const [title, setTitle] = useState(policy?.title ?? '');
  const [titleTouched, setTitleTouched] = useState(!!policy);
  const [provider, setProvider] = useState(policy?.provider ?? '');
  const [policyNumber, setPolicyNumber] = useState(policy?.policy_number ?? '');
  const [premium, setPremium] = useState(moneyInputValue(policy?.premium_cents));
  const [period, setPeriod] = useState<InsurancePeriod>(policy?.premium_period ?? ((input.kind ?? 'car') === 'health' ? 'month' : 'year'));
  const [renewalPremium, setRenewalPremium] = useState(moneyInputValue(policy?.renewal_premium_cents));
  const [excess, setExcess] = useState(moneyInputValue(policy?.excess_cents));
  const [renewsOn, setRenewsOn] = useState(policy?.renews_on ?? '');
  const [claimsPhone, setClaimsPhone] = useState(policy?.claims_phone ?? '');
  const [inCosts, setInCosts] = useState(policy ? policy.in_costs : costs);
  const [remind, setRemind] = useState(policy ? policy.remind : reminders);
  const [remindDays, setRemindDays] = useState(String(policy?.remind_days_before ?? DEFAULT_REMIND_DAYS));
  const [isPrivate, setPrivate] = useState(policy?.private ?? false);
  const [notes, setNotes] = useState(policy?.notes ?? '');
  const [status, setStatus] = useState<Exclude<InsuranceStatus, 'skipped'>>(policy && policy.status !== 'skipped' ? policy.status : 'active');
  // '' is the household's own country.
  const [country, setCountryRaw] = useState(policy?.country && policy.country !== home ? policy.country : '');
  const [costsAmount, setCostsAmount] = useState(moneyInputValue(policy?.costs_cents));
  const [covered, setCovered] = useState<string[]>(policy?.covered_user_ids ?? []);
  const [coveredOther, setCoveredOther] = useState(policy?.covered_other ?? '');
  const [startsOn, setStartsOn] = useState(policy?.starts_on ?? '');
  const [requiredBy, setRequiredBy] = useState(policy?.required_by ?? '');
  const [documentUrl, setDocumentUrl] = useState(policy?.document_url ?? '');
  const [tried, setTried] = useState(false);
  // '' makes a new Costs line; an id takes over that existing line instead.
  const [adoptId, setAdoptId] = useState('');

  /** Picks the country; '' or the household's own is home. */
  const setCountry = (code: string) => setCountryRaw(code && code.toUpperCase() !== home ? code.toUpperCase() : '');
  /** The policy's currency when it is not the household's (from its country), else null. */
  const currency = country ? currencyForPolicyCountry(country, homeCurrency) : null;
  /** Toggles one household member on or off; '' clears them all. */
  const toggleCovered = (userId: string) => setCovered((ids) => (userId ? toggleAssignee(ids, userId) : []));

  const shownTitle = titleTouched ? title : suggestedPolicyTitle(kind);
  const typeTitle = (value: string) => {
    setTitleTouched(true);
    setTitle(value);
  };
  const setKind = (next: InsuranceKind) => {
    setKindRaw(next);
    if (!policy && next === 'health') setPeriod('month');
  };

  const canAdopt = !!api.canAdopt && costs && !policy?.cost_item_id;
  const hint = reminderHint({ renews_on: renewsOn || null, remind, remind_days_before: Number(remindDays) || DEFAULT_REMIND_DAYS });

  const submit = (): InsurancePolicy | null => {
    setTried(true);
    if (!shownTitle.trim()) return null;
    if (documentUrl.trim() && !/^https:\/\//.test(documentUrl.trim())) return null;
    const adopting = !!adoptId && canAdopt;
    const live = opened && liveRow(insurancePolicies$, opened);
    const base = opened ?? buildPolicy({ id: envRandomUUID(), groupId, kind, createdBy: currentUserId, inCosts, remind });
    const form: InsurancePolicy = {
      ...base,
      kind,
      status,
      title: shownTitle.trim(),
      provider: provider.trim() || null,
      policy_number: policyNumber.trim() || null,
      premium_cents: parseMoneyInput(premium),
      premium_period: period,
      renewal_premium_cents: parseMoneyInput(renewalPremium),
      excess_cents: parseMoneyInput(excess),
      renews_on: renewsOn || null,
      claims_phone: claimsPhone.trim() || null,
      in_costs: adopting ? true : costs ? inCosts : base.in_costs,
      ...(adopting ? { cost_item_id: adoptId, cost_item_adopted: true } : {}),
      remind: reminders ? remind : base.remind,
      remind_days_before: Math.min(120, Math.max(0, Number(remindDays) || DEFAULT_REMIND_DAYS)),
      private: isPrivate,
      notes: notes.trim() || null,
      country: country || null,
      currency,
      costs_cents: currency ? parseMoneyInput(costsAmount) : null,
      covered_user_ids: covered,
      covered_other: coveredOther.trim() || null,
      starts_on: startsOn || null,
      required_by: requiredBy.trim() || null,
      document_url: /^https:\/\//.test(documentUrl.trim()) ? documentUrl.trim() : null,
    };
    const saved = live
      ? mergeEdit(live, base, form, [
          ['premium_cents', 'premium_period'],
          ['country', 'currency', 'costs_cents'],
          ['covered_user_ids', 'covered_other'],
        ])
      : form;
    api.save(saved);
    return saved;
  };

  return {
    kind,
    setKind,
    shownTitle,
    typeTitle,
    provider,
    setProvider,
    policyNumber,
    setPolicyNumber,
    premium,
    setPremium,
    period,
    setPeriod,
    renewalPremium,
    setRenewalPremium,
    excess,
    setExcess,
    renewsOn,
    setRenewsOn,
    claimsPhone,
    setClaimsPhone,
    inCosts,
    setInCosts,
    remind,
    setRemind,
    remindDays,
    setRemindDays,
    isPrivate,
    setPrivate,
    notes,
    setNotes,
    status,
    setStatus,
    country,
    setCountry,
    currency,
    costsAmount,
    setCostsAmount,
    covered,
    toggleCovered,
    coveredOther,
    setCoveredOther,
    startsOn,
    setStartsOn,
    requiredBy,
    setRequiredBy,
    documentUrl,
    setDocumentUrl,
    /** The link field holds something that is not an https link. */
    badLink: !!documentUrl.trim() && !/^https:\/\//.test(documentUrl.trim()),
    hint,
    /** The policy can take over an existing Costs line: Costs is on, the server has it, and the policy has no line yet. */
    canAdopt,
    /** Lines it could take over, likely matches first. */
    adoptable: canAdopt ? (api.adoptable?.({ id: policy?.id ?? '', provider: provider.trim() || null, title: shownTitle }) ?? []) : [],
    adoptId,
    setAdoptId,
    tried,
    submit,
  };
}

export type PolicyForm = ReturnType<typeof usePolicyForm>;
