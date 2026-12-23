'use client';

// Cars (HOUP-873): the add and edit form's state and rules, shared by both
// apps' car form sheets. A car keeps only a name and a plate (Guy's reuse
// rule). The sheet only draws the fields.

import { liveRow, mergeEdit } from '../../data/edited-row';
import { cars$ } from '../../data/stores/cars-stores';
import { useItemForm } from '../../hooks/use-item-form';
import { carName, type Car } from './cars';
import type { CarInput } from './use-cars';

const inputOf = (f: { name: string; plate: string }): CarInput => ({ name: f.name, plate: f.plate || null });

export function useCarForm({ open, car, onSave }: { open: boolean; car: Car | null; onSave: (input: CarInput) => void }) {
  const { form, start, set, tried, refuse } = useItemForm(open, () => ({ name: car?.name ?? '', plate: car?.plate ?? '' }));
  const { name, plate } = form;

  const nameError = tried && !carName(name) ? 'Give the car a name' : null;

  /** Saves and says whether it did (false: no name yet). */
  const submit = () => {
    if (!carName(name)) {
      refuse();
      return false;
    }
    onSave(car ? mergeEdit<CarInput>(liveRow(cars$, car), inputOf(start), inputOf(form)) : inputOf(form));
    return true;
  };

  return {
    name,
    setName: (next: string) => set({ name: next }),
    plate,
    setPlate: (next: string) => set({ plate: next }),
    nameError,
    submit,
  };
}
