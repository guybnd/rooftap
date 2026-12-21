// Contacts (HOUP-839): add or edit a contact (Hearth E1-E4). Name, role,
// phone, email and office up top; country, notes and "Just me" behind the
// details. Form state and rules come from core useContactForm. The country
// is chips plus a search, since this sheet is itself a BottomSheet and
// can't nest a picker.
// Web twin: apps/web/src/components/contacts/contact-form-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Contact as ContactIcon } from '@homeup/ui/src/icons';
import { ChoiceChips, DetailsDisclosure, FieldRow, FormSection, Input, ItemFormSheet, Switch, Text } from '@homeup/ui';
import { contactCountryChoices, regionsToOptions, useContactForm, type Contact, type ContactInput } from '@homeup/core';

const SECTION = { id: 'contacts', Icon: ContactIcon };

export function ContactFormSheet({
  open,
  onOpenChange,
  contact,
  onSave,
  onDelete,
  region,
  usedCountries = [],
  canKeepPrivate = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: Contact | null;
  onSave: (input: ContactInput) => void;
  onDelete?: () => void;
  /** The household's country, offered first. */
  region?: string | null;
  /** Countries other contacts use, offered next. */
  usedCountries?: readonly (string | null)[];
  /** Only the person who added a contact can make it "Just me". */
  canKeepPrivate?: boolean;
}) {
  const f = useContactForm({ open, contact, onSave });
  const all = React.useMemo(() => regionsToOptions(), []);
  const [countryQuery, setCountryQuery] = React.useState('');
  React.useEffect(() => {
    if (open) setCountryQuery('');
  }, [open]);
  const countries = React.useMemo(
    () => contactCountryChoices(region, f.country, usedCountries, countryQuery, all),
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
      title={contact ? 'Edit contact' : 'New contact'}
      onSubmit={submit}
      submitLabel={contact ? 'Save' : 'Add contact'}
      onDelete={onDelete}
      deleteLabel="Delete contact"
      deleteConfirmMessage="It comes off every to-do and policy it is on. The to-dos and policies stay."
    >
      <FormSection>
        <FieldRow label="Name" required error={f.nameError}>
          <Input value={f.name} onChangeText={f.setName} placeholder="Mira Levi" maxLength={200} autoFocus={!contact} />
        </FieldRow>
        <FieldRow label="Role">
          <Input value={f.role} onChangeText={f.setRole} placeholder="Insurance broker" maxLength={100} />
        </FieldRow>
        <FieldRow label="Phone">
          <Input value={f.phone} onChangeText={f.setPhone} placeholder="Optional" keyboardType="phone-pad" maxLength={60} />
        </FieldRow>
        <FieldRow label="Email">
          <Input value={f.email} onChangeText={f.setEmail} placeholder="Optional" keyboardType="email-address" autoCapitalize="none" maxLength={200} />
        </FieldRow>
        <FieldRow label="Office">
          <Input value={f.office} onChangeText={f.setOffice} placeholder="Tel Aviv" maxLength={200} />
        </FieldRow>
      </FormSection>
      <DetailsDisclosure count={canKeepPrivate ? 3 : 2}>
        <FormSection>
          <FieldRow label="Country">
            <View className="gap-2">
              <ChoiceChips options={countries} value={f.country} onChange={f.setCountry} accessibilityLabel="Country" />
              <Input value={countryQuery} onChangeText={setCountryQuery} placeholder="Search countries" accessibilityLabel="Search countries" />
            </View>
          </FieldRow>
          <FieldRow label="Notes">
            <Input value={f.notes} onChangeText={f.setNotes} placeholder="Hours, who to ask for" maxLength={2000} />
          </FieldRow>
          {canKeepPrivate && (
            <View className="flex-row items-center gap-3">
              <Text className="min-w-0 flex-1 text-sm text-foreground">Just me</Text>
              <Switch checked={f.isPrivate} onChange={f.setPrivate} label="Just me" />
            </View>
          )}
        </FormSection>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
