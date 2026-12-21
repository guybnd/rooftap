// Cars (HOUP-873): add or edit a car (Hearth E1-E4). A car keeps only a name
// and a plate; rego, warranty, the mechanic, costs and care jobs are linked on
// its page (Guy's reuse rule). Form state and rules come from core useCarForm.
// Web twin: apps/web/src/components/cars/car-form-sheet.tsx.
import * as React from "react";
import { Car as CarIcon } from '@homeup/ui/src/icons';
import { FieldRow, FormSection, Input, ItemFormSheet } from "@homeup/ui";
import { useCarForm, type Car, type CarInput } from "@homeup/core";

const SECTION = { id: "cars", Icon: CarIcon };

export function CarFormSheet({
  open,
  onOpenChange,
  car,
  onSave,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  car: Car | null;
  onSave: (input: CarInput) => void;
  onDelete?: () => void;
}) {
  const f = useCarForm({ open, car, onSave });
  const submit = () => {
    if (f.submit()) onOpenChange(false);
  };
  return (
    <ItemFormSheet
      open={open}
      onOpenChange={onOpenChange}
      section={SECTION}
      title={car ? "Edit car" : "New car"}
      onSubmit={submit}
      submitLabel={car ? "Save" : "Add car"}
      onDelete={onDelete}
      deleteLabel="Delete car"
      deleteConfirmMessage="Its cost lines, policies, care jobs, files and contacts stay where they are."
    >
      <FormSection>
        <FieldRow label="Name" required error={f.nameError}>
          <Input
            value={f.name}
            onChangeText={f.setName}
            placeholder="Mazda CX-5"
            maxLength={120}
            autoFocus={!car}
          />
        </FieldRow>
        <FieldRow label="Plate">
          <Input
            value={f.plate}
            onChangeText={f.setPlate}
            placeholder="ABC 123"
            maxLength={20}
            autoCapitalize="characters"
          />
        </FieldRow>
      </FormSection>
    </ItemFormSheet>
  );
}
