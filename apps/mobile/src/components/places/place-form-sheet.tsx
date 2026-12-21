// Places (HOUP-836): add or edit a place (Hearth E1-E4). A place keeps only a
// name, a country and whether we pay for it or are paid for it; everything
// else is linked on its page. Form state and rules come from core
// usePlaceForm. The country is chips plus a search, since this sheet is
// itself a BottomSheet and can't nest a picker.
// Web twin: apps/web/src/components/places/place-form-sheet.tsx.
import * as React from "react";
import { View } from "react-native";
import { House } from '@homeup/ui/src/icons';
import {
  ChoiceChips,
  FieldRow,
  FormSection,
  Input,
  ItemFormSheet,
} from "@homeup/ui";
import {
  PLACE_ROLE_LABEL,
  contactCountryChoices,
  regionsToOptions,
  usePlaceForm,
  type Place,
  type PlaceInput,
  type PlaceRole,
} from "@homeup/core";

const SECTION = { id: "places", Icon: House };
const ROLES = (["we_are_paid", "we_pay"] as const).map((value) => ({
  value,
  label: PLACE_ROLE_LABEL[value],
}));

export function PlaceFormSheet({
  open,
  onOpenChange,
  place,
  onSave,
  onDelete,
  region,
  usedCountries = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  place: Place | null;
  onSave: (input: PlaceInput) => void;
  onDelete?: () => void;
  /** The household's country, offered first. */
  region?: string | null;
  /** Countries other places use, offered next. */
  usedCountries?: readonly (string | null)[];
}) {
  const f = usePlaceForm({ open, place, onSave });
  const all = React.useMemo(() => regionsToOptions(), []);
  const [countryQuery, setCountryQuery] = React.useState("");
  React.useEffect(() => {
    if (open) setCountryQuery("");
  }, [open]);
  const countries = React.useMemo(
    () =>
      contactCountryChoices(
        region,
        f.country,
        usedCountries,
        countryQuery,
        all,
      ),
    [region, f.country, usedCountries, countryQuery, all],
  );
  const submit = () => {
    if (f.submit()) onOpenChange(false);
  };
  return (
    <ItemFormSheet
      open={open}
      onOpenChange={onOpenChange}
      section={SECTION}
      title={place ? "Edit place" : "New place"}
      onSubmit={submit}
      submitLabel={place ? "Save" : "Add place"}
      onDelete={onDelete}
      deleteLabel="Delete place"
      deleteConfirmMessage="Its cost lines, policies, to-dos, files and contacts stay where they are."
    >
      <FormSection>
        <FieldRow label="Name" required error={f.nameError}>
          <Input
            value={f.name}
            onChangeText={f.setName}
            placeholder="Tel Aviv flat"
            maxLength={120}
            autoFocus={!place}
          />
        </FieldRow>
        <FieldRow label="Money">
          <ChoiceChips<PlaceRole>
            options={ROLES}
            value={f.role}
            onChange={f.setRole}
            accessibilityLabel="Money"
          />
        </FieldRow>
        <FieldRow label="Country">
          <View className="gap-2">
            <ChoiceChips
              options={countries}
              value={f.country}
              onChange={f.setCountry}
              accessibilityLabel="Country"
            />
            <Input
              value={countryQuery}
              onChangeText={setCountryQuery}
              placeholder="Search countries"
              accessibilityLabel="Search countries"
            />
          </View>
        </FieldRow>
      </FormSection>
    </ItemFormSheet>
  );
}
