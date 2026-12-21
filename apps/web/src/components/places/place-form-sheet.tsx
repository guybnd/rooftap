'use client';

// Places (HOUP-836): add or edit a place (Hearth E1-E4). A place keeps only a
// name, a country and whether we pay for it or are paid for it; everything
// else is linked on its page. Form state and rules come from core usePlaceForm.
// Phone twin: apps/mobile/src/components/places/place-form-sheet.tsx.
import { useMemo } from 'react';
import { House } from "@/components/ui/icons";
import { PLACE_ROLE_LABEL, regionsToOptions, usePlaceForm, type Place, type PlaceInput, type PlaceRole } from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow } from '@/components/ui/item-form-sheet';
import { ChoiceChips } from '@/components/ui/item-sheet';
import { Input } from '@/components/ui/input';
import { SearchablePicker } from '@/components/ui/searchable-picker';

const SECTION = { id: 'places', Icon: House };
const ROLES = (['we_are_paid', 'we_pay'] as const).map((value) => ({ value, label: PLACE_ROLE_LABEL[value] }));

export function PlaceFormSheet({
  isOpen,
  onClose,
  place,
  onSave,
  onDelete,
}: {
  isOpen: boolean;
  onClose: () => void;
  place: Place | null;
  onSave: (input: PlaceInput) => void;
  onDelete?: () => void;
}) {
  const f = usePlaceForm({ open: isOpen, place, onSave });
  // 250 countries: built once (Intl.DisplayNames is not cheap).
  const countryOptions = useMemo(() => [{ value: '', primary: 'None' }, ...regionsToOptions()], []);
  const submit = () => {
    if (f.submit()) onClose();
  };
  return (
    <ItemFormSheet
      section={SECTION}
      isOpen={isOpen}
      onClose={onClose}
      title={place ? 'Edit place' : 'New place'}
      onSubmit={submit}
      submitLabel={place ? 'Save' : 'Add place'}
      onDelete={onDelete}
      deleteLabel="Delete place"
      deleteConfirmMessage="Its cost lines, policies, to-dos, files and contacts stay where they are."
    >
      <FormSection>
        <FieldRow label="Name" htmlFor="place-name" required error={f.nameError}>
          <Input id="place-name" value={f.name} onChange={(e) => f.setName(e.target.value)} placeholder="Tel Aviv flat" maxLength={120} autoFocus={!place} />
        </FieldRow>
        <FieldRow label="Money">
          <ChoiceChips<PlaceRole> options={ROLES} value={f.role} onChange={f.setRole} ariaLabel="Money" />
        </FieldRow>
        <FieldRow label="Country">
          <SearchablePicker options={countryOptions} value={f.country || ''} onChange={f.setCountry} placeholder="None" searchPlaceholder="Search countries" ariaLabel="Country" />
        </FieldRow>
      </FormSection>
    </ItemFormSheet>
  );
}
