'use client';

// Add or edit a check: what it is, who it is for, how often, the reminder and
// who sees it. Form state and rules come from core useHealthForm.
// Phone twin: apps/mobile/src/features/health/check-form-sheet.tsx.
import { INTERVAL_UNIT_OPTIONS, useHealthForm, type HealthPage } from '@homeup/core';
import { DatePicker } from '@/components/date-picker';
import { HeartPulse } from '@/components/ui/icons';
import { CountInput } from '@/components/ui/count-input';
import { Input } from '@/components/ui/input';
import { FieldRow, FormSection, ItemFormSheet } from '@/components/ui/item-form-sheet';
import { ChoiceChips } from '@/components/ui/item-sheet';
import { PickChip } from '@/components/ui/pick-chip';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { HEALTH_ICONS } from './health-icons';

const SECTION = { id: 'health', Icon: HeartPulse };

export function CheckFormSheet({ form: page }: { form: HealthPage['form'] }) {
  const f = useHealthForm(page);
  const { form, set } = f;
  const editing = !!page.check;
  return (
    <ItemFormSheet
      isOpen={page.open}
      onClose={page.onClose}
      section={SECTION}
      title={editing ? 'Edit check' : 'New check'}
      onSubmit={f.submit}
      submitLabel={editing ? 'Save' : 'Add check'}
      onDelete={page.onDelete}
      deleteLabel="Delete check"
      deleteConfirmMessage="Its files stay in Documents."
    >
      <FormSection>
        <div role="radiogroup" aria-label="Kind" className="flex flex-wrap gap-[7px]">
          {f.kinds.map((k) => (
            <PickChip key={k.id} role="radio" on={form.kind === k.id} Icon={HEALTH_ICONS[k.id]} label={k.label} onClick={() => f.setKind(k.id)} />
          ))}
        </div>
        <FieldRow label="Name" htmlFor="check-name" error={f.titleError}>
          <Input id="check-name" value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder={f.titleHint} maxLength={200} />
        </FieldRow>
        <FieldRow label="Who it is for" error={f.nameError}>
          <ChoiceChips options={f.whoOptions} value={f.who} onChange={f.setWho} ariaLabel="Who it is for" />
          {f.naming && <Input className="mt-2" value={form.person_name ?? ''} onChange={(e) => f.setName(e.target.value)} placeholder="Their first name" aria-label="Their first name" maxLength={80} />}
        </FieldRow>
      </FormSection>
      <FormSection>
        <div className="flex gap-3">
          <div className="w-24">
            <FieldRow label="Every">
              <CountInput value={form.every_n} onChangeText={f.setEvery} label="Every" />
            </FieldRow>
          </div>
          <div className="flex-1">
            <FieldRow label="Unit">
              <SegmentedControl options={INTERVAL_UNIT_OPTIONS} value={form.every_unit} onChange={f.setUnit} size="sm" ariaLabel="Unit" />
            </FieldRow>
          </div>
        </div>
        <FieldRow label="Last done">
          <DatePicker value={form.last_done ?? ''} onChange={(v) => f.setLastDone(v || null)} emptyLabel="Not yet" chips={false} />
        </FieldRow>
        <FieldRow label="Next due">
          <DatePicker value={form.next_due ?? ''} onChange={(v) => f.setNextDue(v || null)} />
        </FieldRow>
      </FormSection>
      <FormSection>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-foreground">Remind me to book</span>
          <Switch checked={form.remind} onChange={(remind) => set({ remind })} label="Remind me to book" />
        </div>
        {form.remind && (
          <SegmentedControl
            options={f.remindOptions.map((o) => ({ value: String(o.days), label: o.label }))}
            value={String(f.remindDays)}
            onChange={(v) => set({ remind_days_before: Number(v) })}
            wrap
            size="sm"
            ariaLabel="When to remind"
          />
        )}
        {f.canShare && (
          <FieldRow label="Who sees it">
            <div className="flex flex-wrap gap-[7px]">
              {f.seenOptions.map((o) => (
                <PickChip key={o.value} on={f.seen.includes(o.value)} role="switch" label={o.label} onClick={() => f.toggleSeen(o.value)} />
              ))}
            </div>
          </FieldRow>
        )}
        <FieldRow label="Notes" htmlFor="check-notes">
          <textarea
            id="check-notes"
            value={form.notes ?? ''}
            onChange={(e) => set({ notes: e.target.value })}
            className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            maxLength={2000}
            rows={3}
          />
        </FieldRow>
      </FormSection>
    </ItemFormSheet>
  );
}
