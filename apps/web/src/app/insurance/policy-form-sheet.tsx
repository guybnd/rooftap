'use client';

// Insurance: add or edit a policy (Hearth E1-E4). What it covers, its status,
// who it is with, its country (which sets the currency), the premium and when
// it renews sit up top; who it covers, dates, links, reminder, Costs line and
// "Just me" sit behind the details. Form state and rules come from core usePolicyForm.
// Native twin: apps/mobile/src/features/insurance/policy-form-sheet.tsx.
import { DatePicker } from "@/components/date-picker";
import { useMemo } from 'react';
import { Shield } from "@/components/ui/icons";
import {
  adoptOptions,
  countryName,
  currencySymbol,
  personFirstName,
  regionsToOptions,
  INSURANCE_KINDS,
  INSURANCE_KIND_META,
  INSURANCE_PERIODS,
  INSURANCE_STATUSES,
  REMIND_DAY_OPTIONS,
  usePolicyForm,
  type InsuranceApi,
  type InsuranceKind,
  type InsurancePolicy,
  PRIVATE_POLICY_COSTS_NOTE,
  type PersonOption,
  memberLabel, undoToast
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { PeoplePicker } from '@/components/ui/item-sheet';
import { SearchablePicker } from '@/components/ui/searchable-picker';
import { Avatar } from '../setup/assignee-picker';
import { ItemFormSheet, FormSection, FieldRow, DetailsDisclosure } from '@/components/ui/item-form-sheet';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

const SECTION = { id: 'insurance', Icon: Shield };
const CHIP = 'min-h-9 rounded-full px-3 text-[12.5px] font-medium';

export function PolicyFormSheet({
  isOpen,
  onClose,
  policy,
  kind,
  api,
  groupId,
  currentUserId,
  costs,
  reminders,
  region,
}: {
  isOpen: boolean;
  onClose: () => void;
  policy: InsurancePolicy | null;
  kind?: InsuranceKind;
  api: InsuranceApi;
  groupId: string;
  currentUserId: string | null;
  /** insurance.costs is on. */
  costs: boolean;
  /** insurance.reminders is on. */
  reminders: boolean;
  /** The household's region: a policy elsewhere picks its own country. */
  region?: string | null;
}) {
  const f = usePolicyForm({ policy, kind, api, groupId, currentUserId, costs, reminders, region });
  const { groupMembers, memberProfiles } = useDataCache();
  // 250 countries: built once (Intl.DisplayNames is not cheap).
  const countryOptions = useMemo(() => regionsToOptions(), []);
  const people = useMemo<PersonOption[]>(
    () =>
      groupMembers.map((m) => ({
        id: m.user_id,
        name: personFirstName(memberLabel(m.user_id, memberProfiles)),
        face: <Avatar userId={m.user_id} profiles={memberProfiles} size={34} />,
      })),
    [groupMembers, memberProfiles],
  );
  const extended = api.extended;
  const adoptChoices = useMemo(() => adoptOptions(f.adoptable, api.home), [f.adoptable, api.home]);
  const adoptMatch = f.adoptable.some((a) => a.match);
  // Already in Costs? Taking over that line stops a second line fighting over the same payments.
  const adoptField =
    f.canAdopt && adoptChoices.length > 0 ? (
      <FieldRow label="Already in Costs?" hint={f.adoptId ? 'This policy keeps that line’s price in step and leaves its name and payments as they are' : 'Pick the line if Costs already has this premium'}>
        <SearchablePicker
          options={adoptChoices}
          value={f.adoptId || null}
          onChange={f.setAdoptId}
          placeholder="No, add a new line"
          searchPlaceholder="Search Costs lines"
          ariaLabel="Already in Costs"
        />
        {f.adoptId && (
          <button type="button" onClick={() => f.setAdoptId('')} className="mt-1 text-sm text-primary hover:underline">
            Add a new line instead
          </button>
        )}
      </FieldRow>
    ) : null;
  const home = (region ?? '').toUpperCase();

  const submit = () => {
    if (f.submit()) onClose();
  };
  const chip = (active: boolean) => cn(CHIP, active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground');

  return (
    <ItemFormSheet
      section={SECTION}
      isOpen={isOpen}
      onClose={onClose}
      title={policy ? 'Edit policy' : 'New policy'}
      onSubmit={submit}
      submitLabel={policy ? 'Save' : 'Add policy'}
      onDelete={
        policy
          ? () => {
              undoToast(`Removed ${policy.title}`, api.remove(policy.id));
              onClose();
            }
          : undefined
      }
      deleteLabel="Remove policy"
      deleteConfirmMessage={policy?.cost_item_adopted ? 'Its reminder goes. Its Costs line stays: archive it in Costs if you stopped paying.' : 'Its Costs line stops counting and its reminder goes.'}
    >
      <FormSection>
        <FieldRow label="Cover">
          <div className="flex flex-wrap gap-1.5">
            {INSURANCE_KINDS.map((k) => (
              <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => f.setKind(k)} className={chip(f.kind === k)}>
                {INSURANCE_KIND_META[k].label}
              </button>
            ))}
          </div>
        </FieldRow>
        {extended && (
          <FieldRow label="Status">
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Status">
              {INSURANCE_STATUSES.map((x) => (
                <button key={x.value} type="button" role="radio" aria-checked={f.status === x.value} onClick={() => f.setStatus(x.value)} className={chip(f.status === x.value)}>
                  {x.label}
                </button>
              ))}
            </div>
          </FieldRow>
        )}
        <FieldRow label="Name" htmlFor="policy-title" required error={f.tried && !f.shownTitle.trim() ? 'Name the policy' : null}>
          <Input id="policy-title" value={f.shownTitle} onChange={(e) => f.typeTitle(e.target.value)} placeholder="Car" maxLength={120} />
        </FieldRow>
        <FieldRow label="Insurer" htmlFor="policy-provider" hint={costs ? 'The name on your bank statement, so the payment lands on this policy' : undefined}>
          <Input id="policy-provider" value={f.provider} onChange={(e) => f.setProvider(e.target.value)} placeholder="Who it is with" maxLength={120} />
        </FieldRow>
        {extended && (
          <FieldRow label="Country" hint={f.currency ? `Money on this policy is in ${f.currency}` : undefined}>
            <SearchablePicker
              options={countryOptions}
              value={f.country || home || null}
              onChange={f.setCountry}
              placeholder={home ? countryName(home) : 'Country'}
              searchPlaceholder="Search countries"
              ariaLabel="Country"
            />
          </FieldRow>
        )}
        <FieldRow label={f.currency ? `Premium (${currencySymbol(f.currency)})` : 'Premium'} htmlFor="policy-premium">
          <div className="space-y-2">
            <Input id="policy-premium" inputMode="decimal" value={f.premium} onChange={(e) => f.setPremium(e.target.value)} placeholder="0" className="tabular-nums" />
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="How often">
              {INSURANCE_PERIODS.filter((x) => extended || x.value === 'year' || x.value === 'month').map((x) => (
                <button key={x.value} type="button" role="radio" aria-checked={f.period === x.value} onClick={() => f.setPeriod(x.value)} className={chip(f.period === x.value)}>
                  {x.label}
                </button>
              ))}
            </div>
          </div>
        </FieldRow>
        {f.currency && costs && (
          <FieldRow label={`Amount in Costs (${currencySymbol()})`} htmlFor="policy-costs" hint="What leaves your account each time, in your household currency. Leave empty to keep it out of Costs">
            <Input id="policy-costs" inputMode="decimal" value={f.costsAmount} onChange={(e) => f.setCostsAmount(e.target.value)} placeholder="Optional" className="tabular-nums" />
          </FieldRow>
        )}
        {adoptMatch && adoptField}
        <FieldRow label="Renews on" hint={f.hint ?? undefined}>
          <DatePicker value={f.renewsOn} onChange={f.setRenewsOn} emptyLabel="No renewal date" minYear={new Date().getFullYear() - 2} maxYear={new Date().getFullYear() + 3} />
        </FieldRow>
        <FieldRow label="Excess" htmlFor="policy-excess">
          <Input id="policy-excess" inputMode="decimal" value={f.excess} onChange={(e) => f.setExcess(e.target.value)} placeholder="Optional" className="tabular-nums" />
        </FieldRow>
      </FormSection>

      <DetailsDisclosure count={extended ? 9 : 5}>
        <FormSection>
          {extended && (
            <>
              {people.length > 0 && (
                <FieldRow label="Who it covers">
                  <PeoplePicker people={people} selected={f.covered} onChange={f.toggleCovered} />
                </FieldRow>
              )}
              <FieldRow label="Anyone else" htmlFor="policy-covered-other">
                <Input id="policy-covered-other" value={f.coveredOther} onChange={(e) => f.setCoveredOther(e.target.value)} placeholder="Optional" maxLength={120} />
              </FieldRow>
              <FieldRow label="Started on">
                <DatePicker value={f.startsOn} onChange={f.setStartsOn} emptyLabel="No start date" minYear={new Date().getFullYear() - 30} maxYear={new Date().getFullYear()} />
              </FieldRow>
              <FieldRow label="Required by" htmlFor="policy-required" hint="For example the bank, for a mortgage">
                <Input id="policy-required" value={f.requiredBy} onChange={(e) => f.setRequiredBy(e.target.value)} placeholder="Optional" maxLength={120} />
              </FieldRow>
              <FieldRow label="Document link" htmlFor="policy-link" error={f.tried && f.badLink ? 'Use a link that starts with https://' : null}>
                <Input id="policy-link" type="url" value={f.documentUrl} onChange={(e) => f.setDocumentUrl(e.target.value)} placeholder="https://" maxLength={2000} />
              </FieldRow>
            </>
          )}
          <FieldRow label="Policy number" htmlFor="policy-number">
            <Input id="policy-number" value={f.policyNumber} onChange={(e) => f.setPolicyNumber(e.target.value)} maxLength={80} className="tabular-nums" />
          </FieldRow>
          <FieldRow label="Claims phone" htmlFor="policy-phone">
            <Input id="policy-phone" type="tel" value={f.claimsPhone} onChange={(e) => f.setClaimsPhone(e.target.value)} maxLength={40} />
          </FieldRow>
          <FieldRow label="Renewal price" htmlFor="policy-renewal" hint="From the renewal letter, before you renew">
            <Input id="policy-renewal" inputMode="decimal" value={f.renewalPremium} onChange={(e) => f.setRenewalPremium(e.target.value)} placeholder="Optional" className="tabular-nums" />
          </FieldRow>
          {reminders && (
            <>
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 text-sm text-foreground">Remind me before it renews</span>
                <Switch checked={f.remind} onChange={f.setRemind} label="Remind me before it renews" />
              </div>
              {f.remind && (
                <SegmentedControl options={[...REMIND_DAY_OPTIONS]} value={f.remindDays as (typeof REMIND_DAY_OPTIONS)[number]['value']} onChange={f.setRemindDays} ariaLabel="How early" />
              )}
            </>
          )}
          {!adoptMatch && adoptField}
          {costs && !f.adoptId && (
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-sm text-foreground">Count the premium in Costs</span>
              <Switch checked={f.inCosts} onChange={f.setInCosts} label="Count the premium in Costs" />
            </div>
          )}
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 text-sm text-foreground">Just me</span>
            <Switch checked={f.isPrivate} onChange={f.setPrivate} label="Just me" />
          </div>
          {costs && f.isPrivate && <p className="text-xs text-muted-foreground">{PRIVATE_POLICY_COSTS_NOTE}</p>}
          <FieldRow label="Notes" htmlFor="policy-notes">
            <Input id="policy-notes" value={f.notes} onChange={(e) => f.setNotes(e.target.value)} placeholder="What it covers, who to call" maxLength={2000} />
          </FieldRow>
        </FormSection>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
