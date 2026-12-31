// Add or edit a workout: what it was, how long, when and how far. Form state
// and rules come from core useWorkoutForm.
// Web twin: apps/web/src/components/health/workout-form-sheet.tsx.
import * as React from 'react';
import { useToday, useWorkoutForm, workoutDay, type ActivityPage } from '@homeup/core';
import { CountInput, DatePicker, Input, ItemFormSheet, PropertyGroup, PropertyIcon, PropertyRow, SegmentedControl, UnitField } from '@homeup/ui';
import { CalendarDays, Clock, HeartPulse, MapPin } from '@homeup/ui/src/icons';

const SECTION = { id: 'health', Icon: HeartPulse };

export function WorkoutFormSheet({ form: page }: { form: ActivityPage['form'] }) {
  const f = useWorkoutForm(page);
  const { form } = f;
  const editing = !!page.workout;
  const today = useToday();
  return (
    <ItemFormSheet
      open={page.open}
      onOpenChange={(next) => !next && page.onClose()}
      section={SECTION}
      title={editing ? 'Edit workout' : 'Add a workout'}
      onSubmit={f.submit}
      submitLabel={editing ? 'Save' : 'Add'}
      onDelete={page.onDelete}
      deleteLabel="Delete workout"
    >
      <SegmentedControl options={f.kinds} value={f.kind.id} onChange={f.setKind} accessibilityLabel="What it was" />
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
                <Input value={form.km} onChangeText={f.setKm} keyboardType="decimal-pad" selectTextOnFocus maxLength={7} accessibilityLabel="Distance, in kilometres" />
              </UnitField>
            }
          />
        )}
      </PropertyGroup>
    </ItemFormSheet>
  );
}
