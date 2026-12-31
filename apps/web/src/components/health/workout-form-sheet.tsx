'use client';

// Add or edit a workout: what it was, how long, when and how far. Form state
// and rules come from core useWorkoutForm.
// Phone twin: apps/mobile/src/features/health/workout-form-sheet.tsx.
import { useToday, useWorkoutForm, workoutDay, type ActivityPage } from '@homeup/core';
import { DatePicker } from '@/components/date-picker';
import { CountInput } from '@/components/ui/count-input';
import { CalendarDays, Clock, HeartPulse, MapPin } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';
import { ItemFormSheet } from '@/components/ui/item-form-sheet';
import { PropertyGroup, PropertyIcon, PropertyRow } from '@/components/ui/item-sheet';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { UnitField } from '@/components/ui/unit-field';

const SECTION = { id: 'health', Icon: HeartPulse };

export function WorkoutFormSheet({ form: page }: { form: ActivityPage['form'] }) {
  const f = useWorkoutForm(page);
  const { form } = f;
  const editing = !!page.workout;
  const today = useToday();
  return (
    <ItemFormSheet
      isOpen={page.open}
      onClose={page.onClose}
      section={SECTION}
      title={editing ? 'Edit workout' : 'Add a workout'}
      onSubmit={f.submit}
      submitLabel={editing ? 'Save' : 'Add'}
      onDelete={page.onDelete}
      deleteLabel="Delete workout"
    >
      <SegmentedControl options={f.kinds} value={f.kind.id} onChange={f.setKind} ariaLabel="What it was" />
      <PropertyGroup>
        <PropertyRow
          id="time"
          leading={<PropertyIcon Icon={Clock} />}
          label="How long"
          error={f.timeError}
          control={
            <UnitField unit="min">
              <CountInput value={form.minutes} onChangeText={f.setMinutes} label="How long, in minutes" />
            </UnitField>
          }
        />
        <PropertyRow id="day" leading={<PropertyIcon Icon={CalendarDays} />} label="When" value={workoutDay(form.day, today)}>
          <DatePicker value={form.day} onChange={f.setDay} max={today} chips={false} />
        </PropertyRow>
        {f.kind.far && (
          <PropertyRow
            id="distance"
            leading={<PropertyIcon Icon={MapPin} />}
            label="Distance"
            error={f.kmError}
            control={
              <UnitField unit="km">
                <Input value={form.km} onChange={(e) => f.setKm(e.target.value)} inputMode="decimal" maxLength={7} aria-label="Distance, in kilometres" />
              </UnitField>
            }
          />
        )}
      </PropertyGroup>
    </ItemFormSheet>
  );
}
