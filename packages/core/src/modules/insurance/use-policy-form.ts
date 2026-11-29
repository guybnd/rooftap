'use client';

// Insurance: the add and edit form's state, shared by the web and phone
// sheets so neither holds the rules. Money fields are text while typing and
// minor units once saved.

import { useState } from 'react';
import { envRandomUUID } from '../../data/store-environment';
import {
  buildPolicy,
  moneyInputValue,
  parseMoneyInput,
  reminderHint,
  suggestedPolicyTitle,
  DEFAULT_REMIND_DAYS,
  type InsuranceKind,
  type InsurancePeriod,
  type InsurancePolicy,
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
  api: Pick<InsuranceApi, 'save'>;
  groupId: string;
  currentUserId: string | null;
  /** insurance.costs is on: offer the Costs switch and default it on. */
  costs: boolean;
  /** insurance.reminders is on: offer the reminder and default it on. */
  reminders: boolean;
}) {
  const { policy, api, groupId, currentUserId, costs, reminders } = input;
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
  const [tried, setTried] = useState(false);

  const shownTitle = titleTouched ? title : suggestedPolicyTitle(kind);
  const typeTitle = (value: string) => {
    setTitleTouched(true);
    setTitle(value);
  };
  const setKind = (next: InsuranceKind) => {
    setKindRaw(next);
    if (!policy && next === 'health') setPeriod('month');
  };

  const hint = reminderHint({ renews_on: renewsOn || null, remind, remind_days_before: Number(remindDays) || DEFAULT_REMIND_DAYS });

  const submit = (): InsurancePolicy | null => {
    setTried(true);
    if (!shownTitle.trim()) return null;
    const base = policy ?? buildPolicy({ id: envRandomUUID(), groupId, kind, createdBy: currentUserId, inCosts, remind });
    const saved: InsurancePolicy = {
      ...base,
      kind,
      status: 'active',
      title: shownTitle.trim(),
      provider: provider.trim() || null,
      policy_number: policyNumber.trim() || null,
      premium_cents: parseMoneyInput(premium),
      premium_period: period,
      renewal_premium_cents: parseMoneyInput(renewalPremium),
      excess_cents: parseMoneyInput(excess),
      renews_on: renewsOn || null,
      claims_phone: claimsPhone.trim() || null,
      in_costs: costs ? inCosts : base.in_costs,
      remind: reminders ? remind : base.remind,
      remind_days_before: Math.min(120, Math.max(0, Number(remindDays) || DEFAULT_REMIND_DAYS)),
      private: isPrivate,
      notes: notes.trim() || null,
    };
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
    hint,
    tried,
    submit,
  };
}

export type PolicyForm = ReturnType<typeof usePolicyForm>;
