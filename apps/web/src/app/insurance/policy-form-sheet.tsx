'use client';

// Insurance: add or edit a policy (Hearth E1-E4). What it covers, who it is
// with, the premium and when it renews sit up top; the policy number, claims
// line, renewal price, reminder, Costs line and "Just me" sit behind the
// details. Form state and rules come from core usePolicyForm.
// Native twin: apps/mobile/src/features/insurance/policy-form-sheet.tsx.
import { Shield } from 'lucide-react';
import { INSURANCE_KINDS, INSURANCE_KIND_META, REMIND_DAY_OPTIONS, usePolicyForm, type InsuranceApi, type InsuranceKind, type InsurancePolicy } from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow, DetailsDisclosure } from '@/components/ui/item-form-sheet';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { toastUndoAction } from '@/lib/undo-toast';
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
}) {
  const f = usePolicyForm({ policy, kind, api, groupId, currentUserId, costs, reminders });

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
              toastUndoAction(`Removed ${policy.title}`, api.remove(policy.id));
              onClose();
            }
          : undefined
      }
      deleteLabel="Remove policy"
      deleteConfirmMessage="Its Costs line stops counting and its reminder goes."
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
        <FieldRow label="Name" htmlFor="policy-title" required error={f.tried && !f.shownTitle.trim() ? 'Name the policy' : null}>
          <Input id="policy-title" value={f.shownTitle} onChange={(e) => f.typeTitle(e.target.value)} placeholder="Car" maxLength={120} />
        </FieldRow>
        <FieldRow label="Insurer" htmlFor="policy-provider" hint={costs ? 'The name on your bank statement, so the payment lands on this policy' : undefined}>
          <Input id="policy-provider" value={f.provider} onChange={(e) => f.setProvider(e.target.value)} placeholder="Who it is with" maxLength={120} />
        </FieldRow>
        <FieldRow label="Premium" htmlFor="policy-premium">
          <div className="flex items-center gap-2">
            <Input id="policy-premium" inputMode="decimal" value={f.premium} onChange={(e) => f.setPremium(e.target.value)} placeholder="0" className="tabular-nums" />
            <SegmentedControl
              options={[{ value: 'year', label: 'Yearly' }, { value: 'month', label: 'Monthly' }]}
              value={f.period}
              onChange={f.setPeriod}
              ariaLabel="How often"
              className="shrink-0"
            />
          </div>
        </FieldRow>
        <FieldRow label="Renews on" htmlFor="policy-renews" hint={f.hint ?? undefined}>
          <Input id="policy-renews" type="date" value={f.renewsOn} onChange={(e) => f.setRenewsOn(e.target.value)} />
        </FieldRow>
        <FieldRow label="Excess" htmlFor="policy-excess">
          <Input id="policy-excess" inputMode="decimal" value={f.excess} onChange={(e) => f.setExcess(e.target.value)} placeholder="Optional" className="tabular-nums" />
        </FieldRow>
      </FormSection>

      <DetailsDisclosure count={5}>
        <FormSection>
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
          {costs && (
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-sm text-foreground">Count the premium in Costs</span>
              <Switch checked={f.inCosts} onChange={f.setInCosts} label="Count the premium in Costs" />
            </div>
          )}
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 text-sm text-foreground">Just me</span>
            <Switch checked={f.isPrivate} onChange={f.setPrivate} label="Just me" />
          </div>
          <FieldRow label="Notes" htmlFor="policy-notes">
            <Input id="policy-notes" value={f.notes} onChange={(e) => f.setNotes(e.target.value)} placeholder="What it covers, who to call" maxLength={2000} />
          </FieldRow>
        </FormSection>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
