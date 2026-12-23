// Insurance: add or edit a policy (Hearth E1-E4). What it covers, its status,
// who it is with, its country (which sets the currency), the premium and when
// it renews sit up top; who it covers, dates, links, reminder, Costs line and "Just me" sit behind the
// details. Form state and rules come from core usePolicyForm. The web form's
// date inputs are DatePicker here and its country picker is an inline
// search, since this sheet is itself a BottomSheet and can't nest another.
// Web twin: apps/web/src/app/insurance/policy-form-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Shield } from '@homeup/ui/src/icons';
import {
  Avatar,
  DatePicker,
  DetailsDisclosure,
  FieldRow,
  FormSection,
  Input,
  ItemFormSheet,
  memberLabel,
  PeoplePicker,
  SegmentedControl,
  Switch,
  Text,
  toast,
  type PersonOption,
} from '@homeup/ui';
import {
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
} from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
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
  region,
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
  /** The household's region: a policy elsewhere picks its own country. */
  region?: string | null;
}) {
  const f = usePolicyForm({ policy, kind, api, groupId, currentUserId, costs, reminders, region });
  const { groupMembers, memberProfiles } = useDataCache();
  const extended = api.extended;
  const home = (region ?? '').toUpperCase();
  const people = React.useMemo<PersonOption[]>(
    () =>
      groupMembers.map((m) => ({
        id: m.user_id,
        name: personFirstName(memberLabel(m.user_id, memberProfiles)),
        face: <Avatar userId={m.user_id} profiles={memberProfiles} size={34} />,
      })),
    [groupMembers, memberProfiles],
  );
  // The country search: the household's country, the picked one, then up to
  // six matches for what is typed (250 countries, built once).
  const allCountries = React.useMemo(() => regionsToOptions(), []);
  const [countryQuery, setCountryQuery] = React.useState('');
  const picked = f.country || home;
  const countryChips = React.useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    const found = q
      ? allCountries.filter((c) => `${c.primary} ${c.searchText ?? ''}`.toLowerCase().includes(q)).slice(0, 6).map((c) => c.value)
      : [];
    return [...new Set([home, picked, ...found].filter(Boolean))];
  }, [allCountries, countryQuery, home, picked]);

  // Already in Costs? The likely matches, the picked line, then up to six
  // lines matching what is typed.
  const [lineQuery, setLineQuery] = React.useState('');
  const adoptMatch = f.adoptable.some((a) => a.match);
  const lineChips = React.useMemo(() => {
    const q = lineQuery.trim().toLowerCase();
    const found = q ? f.adoptable.filter((a) => `${a.line.name} ${a.line.provider ?? ''}`.toLowerCase().includes(q)).slice(0, 6) : [];
    const keep = f.adoptable.filter((a) => a.match || a.line.id === f.adoptId);
    return [...new Map([...keep, ...found].map((a) => [a.line.id, a])).values()];
  }, [f.adoptable, f.adoptId, lineQuery]);
  const adoptField =
    f.canAdopt && f.adoptable.length > 0 ? (
      <FieldRow label="Already in Costs?" hint={f.adoptId ? 'This policy keeps that line’s price in step and leaves its name and payments as they are' : 'Pick the line if Costs already has this premium'}>
        <View className="gap-2">
          <View className="flex-row flex-wrap gap-1.5">
            <Chip label="No, add a new line" selected={!f.adoptId} onPress={() => f.setAdoptId('')} />
            {lineChips.map((a) => (
              <Chip key={a.line.id} label={a.line.name} selected={f.adoptId === a.line.id} onPress={() => f.setAdoptId(a.line.id)} />
            ))}
          </View>
          <Input value={lineQuery} onChangeText={setLineQuery} placeholder="Search Costs lines" accessibilityLabel="Search Costs lines" />
        </View>
      </FieldRow>
    ) : null;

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
      deleteConfirmMessage={policy?.cost_item_adopted ? 'Its reminder goes. Its Costs line stays: archive it in Costs if you stopped paying.' : 'Its Costs line stops counting and its reminder goes.'}
    >
      <FormSection>
        <FieldRow label="Cover">
          <View className="flex-row flex-wrap gap-1.5">
            {INSURANCE_KINDS.map((k) => (
              <Chip key={k} label={INSURANCE_KIND_META[k].label} selected={f.kind === k} onPress={() => f.setKind(k)} />
            ))}
          </View>
        </FieldRow>
        {extended && (
          <FieldRow label="Status">
            <View className="flex-row flex-wrap gap-1.5">
              {INSURANCE_STATUSES.map((x) => (
                <Chip key={x.value} label={x.label} selected={f.status === x.value} onPress={() => f.setStatus(x.value)} />
              ))}
            </View>
          </FieldRow>
        )}
        <FieldRow label="Name" required error={f.tried && !f.shownTitle.trim() ? 'Name the policy' : null}>
          <Input value={f.shownTitle} onChangeText={f.typeTitle} placeholder="Car" maxLength={120} />
        </FieldRow>
        <FieldRow label="Insurer" hint={costs ? 'The name on your bank statement, so the payment lands on this policy' : undefined}>
          <Input value={f.provider} onChangeText={f.setProvider} placeholder="Who it is with" maxLength={120} />
        </FieldRow>
        {extended && (
          <FieldRow label="Country" hint={f.currency ? `Money on this policy is in ${f.currency}` : undefined}>
            <View className="gap-2">
              <View className="flex-row flex-wrap gap-1.5">
                {countryChips.map((code) => (
                  <Chip key={code} label={countryName(code)} selected={picked === code} onPress={() => f.setCountry(code)} />
                ))}
              </View>
              <Input value={countryQuery} onChangeText={setCountryQuery} placeholder="Search countries" accessibilityLabel="Search countries" />
            </View>
          </FieldRow>
        )}
        <FieldRow label={f.currency ? `Premium (${currencySymbol(f.currency)})` : 'Premium'}>
          <View className="gap-2">
            <Input keyboardType="decimal-pad" value={f.premium} onChangeText={f.setPremium} placeholder="0" className="tabular-nums" accessibilityLabel="Premium" />
            <View className="flex-row flex-wrap gap-1.5" accessibilityLabel="How often">
              {INSURANCE_PERIODS.filter((x) => extended || x.value === 'year' || x.value === 'month').map((x) => (
                <Chip key={x.value} label={x.label} selected={f.period === x.value} onPress={() => f.setPeriod(x.value)} />
              ))}
            </View>
          </View>
        </FieldRow>
        {f.currency && costs && (
          <FieldRow label={`Amount in Costs (${currencySymbol()})`} hint="What leaves your account each time, in your household currency. Leave empty to keep it out of Costs">
            <Input keyboardType="decimal-pad" value={f.costsAmount} onChangeText={f.setCostsAmount} placeholder="Optional" className="tabular-nums" />
          </FieldRow>
        )}
        {adoptMatch && adoptField}
        <FieldRow label="Renews on" hint={f.hint ?? undefined}>
          <DatePicker value={f.renewsOn} onChange={f.setRenewsOn} emptyLabel="No renewal date" minYear={new Date().getFullYear() - 2} maxYear={new Date().getFullYear() + 3} />
        </FieldRow>
        <FieldRow label="Excess">
          <Input keyboardType="decimal-pad" value={f.excess} onChangeText={f.setExcess} placeholder="Optional" className="tabular-nums" />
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
              <FieldRow label="Anyone else">
                <Input value={f.coveredOther} onChangeText={f.setCoveredOther} placeholder="Optional" maxLength={120} />
              </FieldRow>
              <FieldRow label="Started on">
                <DatePicker value={f.startsOn} onChange={f.setStartsOn} emptyLabel="No start date" minYear={new Date().getFullYear() - 30} maxYear={new Date().getFullYear()} />
              </FieldRow>
              <FieldRow label="Required by" hint="For example the bank, for a mortgage">
                <Input value={f.requiredBy} onChangeText={f.setRequiredBy} placeholder="Optional" maxLength={120} />
              </FieldRow>
              <FieldRow label="Document link" error={f.tried && f.badLink ? 'Use a link that starts with https://' : null}>
                <Input keyboardType="url" autoCapitalize="none" value={f.documentUrl} onChangeText={f.setDocumentUrl} placeholder="https://" maxLength={2000} />
              </FieldRow>
            </>
          )}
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
          {!adoptMatch && adoptField}
          {costs && !f.adoptId && (
            <View className="flex-row items-center gap-3">
              <Text className="min-w-0 flex-1 text-sm text-foreground">Count the premium in Costs</Text>
              <Switch checked={f.inCosts} onChange={f.setInCosts} label="Count the premium in Costs" />
            </View>
          )}
          <View className="flex-row items-center gap-3">
            <Text className="min-w-0 flex-1 text-sm text-foreground">Just me</Text>
            <Switch checked={f.isPrivate} onChange={f.setPrivate} label="Just me" />
          </View>
          {costs && f.isPrivate && <Text className="text-xs text-muted-foreground">{PRIVATE_POLICY_COSTS_NOTE}</Text>}
          <FieldRow label="Notes">
            <Input value={f.notes} onChangeText={f.setNotes} placeholder="What it covers, who to call" maxLength={2000} />
          </FieldRow>
        </FormSection>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
