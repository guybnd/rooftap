// Add or edit a check: what it is, who it is for, how often, the reminder and
// who sees it. Form state and rules come from core useHealthForm.
// Web twin: apps/web/src/components/health/check-form-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { INTERVAL_UNIT_OPTIONS, useHealthForm, type HealthPage } from '@homeup/core';
import { ChoiceChips, CountInput, DatePicker, FieldRow, FormSection, Input, ItemFormSheet, PickChip, SegmentedControl, Switch, Text } from '@homeup/ui';
import { HeartPulse } from '@homeup/ui/src/icons';
import { HEALTH_ICONS } from './health-icons';

const SECTION = { id: 'health', Icon: HeartPulse };

export function CheckFormSheet({ form: page }: { form: HealthPage['form'] }) {
  const f = useHealthForm(page);
  const { form, set } = f;
  const editing = !!page.check;
  return (
    <ItemFormSheet
      open={page.open}
      onOpenChange={(next) => !next && page.onClose()}
      section={SECTION}
      title={editing ? 'Edit check' : 'New check'}
      onSubmit={f.submit}
      submitLabel={editing ? 'Save' : 'Add check'}
      onDelete={page.onDelete}
      deleteLabel="Delete check"
      deleteConfirmMessage="Its files stay in Documents."
    >
      <FormSection>
        <View accessibilityRole="radiogroup" accessibilityLabel="Kind" className="flex-row flex-wrap gap-[7px]">
          {f.kinds.map((k) => (
            <PickChip key={k.id} role="radio" on={form.kind === k.id} Icon={HEALTH_ICONS[k.id]} label={k.label} onPress={() => f.setKind(k.id)} />
          ))}
        </View>
        <FieldRow label="Name" error={f.titleError}>
          <Input value={form.title} onChangeText={(title) => set({ title })} placeholder={f.titleHint} maxLength={200} />
        </FieldRow>
        <FieldRow label="Who it is for" error={f.nameError}>
          <ChoiceChips options={f.whoOptions} value={f.who} onChange={f.setWho} accessibilityLabel="Who it is for" />
          {f.naming && <Input className="mt-2" value={form.person_name ?? ''} onChangeText={f.setName} placeholder="Their first name" accessibilityLabel="Their first name" maxLength={80} />}
        </FieldRow>
      </FormSection>
      <FormSection>
        <View className="flex-row gap-3">
          <View className="w-24">
            <FieldRow label="Every">
              <CountInput value={form.every_n} onChangeText={f.setEvery} label="Every" />
            </FieldRow>
          </View>
          <View className="flex-1">
            <FieldRow label="Unit">
              <SegmentedControl options={INTERVAL_UNIT_OPTIONS} value={form.every_unit} onChange={f.setUnit} size="sm" accessibilityLabel="Unit" />
            </FieldRow>
          </View>
        </View>
        <FieldRow label="Last done">
          <DatePicker value={form.last_done ?? ''} onChange={(v) => f.setLastDone(v || null)} emptyLabel="Not yet" chips={false} />
        </FieldRow>
        <FieldRow label="Next due">
          <DatePicker value={form.next_due ?? ''} onChange={(v) => f.setNextDue(v || null)} />
        </FieldRow>
      </FormSection>
      <FormSection>
        <View className="flex-row items-center justify-between gap-3">
          <Text className="text-sm font-medium text-foreground">Remind me to book</Text>
          <Switch checked={form.remind} onChange={(remind) => set({ remind })} label="Remind me to book" />
        </View>
        {form.remind && (
          <SegmentedControl
            options={f.remindOptions.map((o) => ({ value: String(o.days), label: o.label }))}
            value={String(f.remindDays)}
            onChange={(v) => set({ remind_days_before: Number(v) })}
            wrap
            size="sm"
            accessibilityLabel="When to remind"
          />
        )}
        {f.canShare && (
          <FieldRow label="Who sees it">
            <View className="flex-row flex-wrap gap-[7px]">
              {f.seenOptions.map((o) => (
                <PickChip key={o.value} on={f.seen.includes(o.value)} role="switch" label={o.label} onPress={() => f.toggleSeen(o.value)} />
              ))}
            </View>
          </FieldRow>
        )}
        <FieldRow label="Notes">
          <Input value={form.notes ?? ''} onChangeText={(notes) => set({ notes })} multiline maxLength={2000} accessibilityLabel="Notes" />
        </FieldRow>
      </FormSection>
    </ItemFormSheet>
  );
}
