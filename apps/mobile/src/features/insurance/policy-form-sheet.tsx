// Insurance: add or edit a policy (Hearth E1-E4). What it covers, who it is
// with, the premium and when it renews sit up top; the policy number, claims
// line, renewal price, reminder, Costs line and "Just me" sit behind the
// details. Form state and rules come from core usePolicyForm. The web form's
// date input is DateScrollField here, since this sheet is itself a
// BottomSheet and can't nest another.
// Web twin: apps/web/src/app/insurance/policy-form-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Shield } from 'lucide-react-native';
import { DateScrollField, DetailsDisclosure, FieldRow, FormSection, Input, ItemFormSheet, SegmentedControl, Switch, Text, toast } from '@homeup/ui';
import { INSURANCE_KINDS, INSURANCE_KIND_META, REMIND_DAY_OPTIONS, usePolicyForm, type InsuranceApi, type InsuranceKind, type InsurancePolicy } from '@homeup/core';
import { Chip } from './chip';

const SECTION = { id: 'insurance', Icon: Shield };

export function PolicyFormSheet({
  open,
  onOpenChange,
  policy,
  kind,
  api,
  groupId,
  currentUserId,
  costs,
  reminders,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
    if (f.submit()) onOpenChange(false);
  };

  return (
    <ItemFormSheet
      open={open}
      onOpenChange={onOpenChange}
      section={SECTION}
      title={policy ? 'Edit policy' : 'New policy'}
      onSubmit={submit}
      submitLabel={policy ? 'Save' : 'Add policy'}
      onDelete={
        policy
          ? () => {
              const undo = api.remove(policy.id);
              toast.message(`Removed ${policy.title}`, { duration: 4000, action: { label: 'Undo', onPress: undo } });
              onOpenChange(false);
            }
          : undefined
      }
      deleteLabel="Remove policy"
      deleteConfirmMessage="Its Costs line stops counting and its reminder goes."
    >
      <FormSection>
        <FieldRow label="Cover">
          <View className="flex-row flex-wrap gap-1.5">
            {INSURANCE_KINDS.map((k) => (
              <Chip key={k} label={INSURANCE_KIND_META[k].label} selected={f.kind === k} onPress={() => f.setKind(k)} />
            ))}
          </View>
        </FieldRow>
        <FieldRow label="Name" required error={f.tried && !f.shownTitle.trim() ? 'Name the policy' : null}>
          <Input value={f.shownTitle} onChangeText={f.typeTitle} placeholder="Car" maxLength={120} />
        </FieldRow>
        <FieldRow label="Insurer" hint={costs ? 'The name on your bank statement, so the payment lands on this policy' : undefined}>
          <Input value={f.provider} onChangeText={f.setProvider} placeholder="Who it is with" maxLength={120} />
        </FieldRow>
        <FieldRow label="Premium">
          <View className="flex-row items-center gap-2">
            <View className="flex-1">
              <Input keyboardType="decimal-pad" value={f.premium} onChangeText={f.setPremium} placeholder="0" className="tabular-nums" accessibilityLabel="Premium" />
            </View>
            <SegmentedControl
              options={[{ value: 'year', label: 'Yearly' }, { value: 'month', label: 'Monthly' }]}
              value={f.period}
              onChange={f.setPeriod}
              accessibilityLabel="How often"
            />
          </View>
        </FieldRow>
        <FieldRow label="Renews on" hint={f.hint ?? undefined}>
          <DateScrollField value={f.renewsOn} onChange={f.setRenewsOn} emptyLabel="No renewal date. Spin to set one" minYear={new Date().getFullYear() - 2} maxYear={new Date().getFullYear() + 3} />
        </FieldRow>
        <FieldRow label="Excess">
          <Input keyboardType="decimal-pad" value={f.excess} onChangeText={f.setExcess} placeholder="Optional" className="tabular-nums" />
        </FieldRow>
      </FormSection>

      <DetailsDisclosure count={5}>
        <FormSection>
          <FieldRow label="Policy number">
            <Input value={f.policyNumber} onChangeText={f.setPolicyNumber} maxLength={80} className="tabular-nums" />
          </FieldRow>
          <FieldRow label="Claims phone">
            <Input keyboardType="phone-pad" value={f.claimsPhone} onChangeText={f.setClaimsPhone} maxLength={40} />
          </FieldRow>
          <FieldRow label="Renewal price" hint="From the renewal letter, before you renew">
            <Input keyboardType="decimal-pad" value={f.renewalPremium} onChangeText={f.setRenewalPremium} placeholder="Optional" className="tabular-nums" />
          </FieldRow>
          {reminders && (
            <>
              <View className="flex-row items-center gap-3">
                <Text className="min-w-0 flex-1 text-sm text-foreground">Remind me before it renews</Text>
                <Switch checked={f.remind} onChange={f.setRemind} label="Remind me before it renews" />
              </View>
              {f.remind && (
                <SegmentedControl
                  options={[...REMIND_DAY_OPTIONS]}
                  value={f.remindDays as (typeof REMIND_DAY_OPTIONS)[number]['value']}
                  onChange={f.setRemindDays}
                  accessibilityLabel="How early"
                />
              )}
            </>
          )}
          {costs && (
            <View className="flex-row items-center gap-3">
              <Text className="min-w-0 flex-1 text-sm text-foreground">Count the premium in Costs</Text>
              <Switch checked={f.inCosts} onChange={f.setInCosts} label="Count the premium in Costs" />
            </View>
          )}
          <View className="flex-row items-center gap-3">
            <Text className="min-w-0 flex-1 text-sm text-foreground">Just me</Text>
            <Switch checked={f.isPrivate} onChange={f.setPrivate} label="Just me" />
          </View>
          <FieldRow label="Notes">
            <Input value={f.notes} onChangeText={f.setNotes} placeholder="What it covers, who to call" maxLength={2000} />
          </FieldRow>
        </FormSection>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
