'use client';

// Cars (HOUP-873): the add and edit form's state and rules, shared by both
// apps' car form sheets. A car keeps only a name and a plate (Guy's reuse
// rule). The sheet only draws the fields.

import { useEffect, useState } from 'react';
import { carName, type Car } from './cars';
import type { CarInput } from './use-cars';

export function useCarForm({ open, car, onSave }: { open: boolean; car: Car | null; onSave: (input: CarInput) => void }) {
  const [name, setName] = useState('');
  const [plate, setPlate] = useState('');
  const [tried, setTried] = useState(false);

  // Fresh fields each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setName(car?.name ?? '');
    setPlate(car?.plate ?? '');
    setTried(false);
  }, [open, car]);

  const nameError = tried && !carName(name) ? 'Give the car a name' : null;

  /** Saves and says whether it did (false: no name yet). */
  const submit = () => {
    setTried(true);
    if (!carName(name)) return false;
    onSave({ name, plate: plate || null });
    return true;
  };

  return { name, setName, plate, setPlate, nameError, submit };
}
