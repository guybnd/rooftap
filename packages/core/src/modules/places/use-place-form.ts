'use client';

// Places (HOUP-836): the add and edit form's state and rules, shared by both
// apps' place form sheets. A place keeps only a name, a country and whether
// we pay for it or are paid for it (Guy's reuse rule). The sheet only draws
// the fields.

import { useEffect, useState } from 'react';
import { placeName, type Place, type PlaceRole } from './places';

export interface PlaceInput {
  name: string;
  role: PlaceRole;
  country: string | null;
}

export function usePlaceForm({ open, place, onSave }: { open: boolean; place: Place | null; onSave: (input: PlaceInput) => void }) {
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [role, setRole] = useState<PlaceRole>('we_are_paid');
  const [tried, setTried] = useState(false);

  // Fresh fields each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setName(place?.name ?? '');
    setCountry(place?.country ?? '');
    setRole(place?.role ?? 'we_are_paid');
    setTried(false);
  }, [open, place]);

  const nameError = tried && !placeName(name) ? 'Give the place a name' : null;

  /** Saves and says whether it did (false: no name yet). */
  const submit = () => {
    setTried(true);
    if (!placeName(name)) return false;
    onSave({ name, role, country: country || null });
    return true;
  };

  return { name, setName, country, setCountry, role, setRole, nameError, submit };
}
