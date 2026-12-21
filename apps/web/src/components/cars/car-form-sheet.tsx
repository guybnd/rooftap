'use client';

// Cars (HOUP-873): add or edit a car (Hearth E1-E4). A car keeps only a name
// and a plate; rego, warranty, the mechanic, costs and care jobs are linked on
// its page (Guy's reuse rule). Form state and rules come from core useCarForm.
// Phone twin: apps/mobile/src/components/cars/car-form-sheet.tsx.
import { Car as CarIcon } from "@/components/ui/icons";
import { useCarForm, type Car, type CarInput } from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow } from '@/components/ui/item-form-sheet';
import { Input } from '@/components/ui/input';

const SECTION = { id: 'cars', Icon: CarIcon };

export function CarFormSheet({
  isOpen,
  onClose,
  car,
  onSave,
  onDelete,
}: {
  isOpen: boolean;
  onClose: () => void;
  car: Car | null;
  onSave: (input: CarInput) => void;
  onDelete?: () => void;
}) {
  const f = useCarForm({ open: isOpen, car, onSave });
  const submit = () => {
    if (f.submit()) onClose();
  };
  return (
    <ItemFormSheet
      section={SECTION}
      isOpen={isOpen}
      onClose={onClose}
      title={car ? 'Edit car' : 'New car'}
      onSubmit={submit}
      submitLabel={car ? 'Save' : 'Add car'}
      onDelete={onDelete}
      deleteLabel="Delete car"
      deleteConfirmMessage="Its cost lines, policies, care jobs, files and contacts stay where they are."
    >
      <FormSection>
        <FieldRow label="Name" htmlFor="car-name" required error={f.nameError}>
          <Input id="car-name" value={f.name} onChange={(e) => f.setName(e.target.value)} placeholder="Mazda CX-5" maxLength={120} autoFocus={!car} />
        </FieldRow>
        <FieldRow label="Plate" htmlFor="car-plate">
          <Input id="car-plate" value={f.plate} onChange={(e) => f.setPlate(e.target.value)} placeholder="ABC 123" maxLength={20} autoCapitalize="characters" />
        </FieldRow>
      </FormSection>
    </ItemFormSheet>
  );
}
