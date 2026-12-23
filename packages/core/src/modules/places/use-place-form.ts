'use client';

// Places (HOUP-836): the add and edit form's state and rules, shared by both
// apps' place form sheets. A place keeps only a name, a country and whether
// we pay for it or are paid for it (Guy's reuse rule). The sheet only draws
// the fields.

import { liveRow, mergeEdit } from '../../data/edited-row';
import { places$ } from '../../data/stores/places-stores';
import { useItemForm } from '../../hooks/use-item-form';
import { placeName, type Place, type PlaceRole } from './places';

export interface PlaceInput {
  name: string;
  role: PlaceRole;
  country: string | null;
}

const inputOf = (f: { name: string; role: PlaceRole; country: string }): PlaceInput => ({ name: f.name, role: f.role, country: f.country || null });

export function usePlaceForm({ open, place, onSave }: { open: boolean; place: Place | null; onSave: (input: PlaceInput) => void }) {
  const { form, start, set, tried, refuse } = useItemForm(open, () => ({
    name: place?.name ?? '',
    country: place?.country ?? '',
    role: (place?.role ?? 'we_are_paid') as PlaceRole,
  }));
  const { name, country, role } = form;

  const nameError = tried && !placeName(name) ? 'Give the place a name' : null;

  /** Saves and says whether it did (false: no name yet). */
  const submit = () => {
    if (!placeName(name)) {
      refuse();
      return false;
    }
    onSave(place ? mergeEdit<PlaceInput>(liveRow(places$, place), inputOf(start), inputOf(form)) : inputOf(form));
    return true;
  };

  return {
    name,
    setName: (next: string) => set({ name: next }),
    country,
    setCountry: (next: string) => set({ country: next }),
    role,
    setRole: (next: PlaceRole) => set({ role: next }),
    nameError,
    submit,
  };
}
