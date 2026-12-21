'use client';

// Contacts (HOUP-839): add or edit a contact (Hearth E1-E4). Name, role,
// phone, email and office up top; country, notes and "Just me" behind the
// details. Form state and rules come from core useContactForm.
// Phone twin: apps/mobile/src/components/contacts/contact-form-sheet.tsx.
import { useMemo } from 'react';
import { Contact as ContactIcon } from "@/components/ui/icons";
import { regionsToOptions, useContactForm, type Contact, type ContactInput } from '@homeup/core';
import { ItemFormSheet, FormSection, FieldRow, DetailsDisclosure } from '@/components/ui/item-form-sheet';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { SearchablePicker } from '@/components/ui/searchable-picker';

const SECTION = { id: 'contacts', Icon: ContactIcon };

export function ContactFormSheet({
  isOpen,
  onClose,
  contact,
  initialName,
  onSave,
  onDelete,
  canKeepPrivate = true,
}: {
  isOpen: boolean;
  onClose: () => void;
  contact: Contact | null;
  initialName?: string;
  onSave: (input: ContactInput) => void;
  onDelete?: () => void;
  /** Only the person who added a contact can make it "Just me". */
  canKeepPrivate?: boolean;
}) {
  const f = useContactForm({ open: isOpen, contact, initialName, onSave });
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
      title={contact ? 'Edit contact' : 'New contact'}
      onSubmit={submit}
      submitLabel={contact ? 'Save' : 'Add contact'}
      onDelete={onDelete}
      deleteLabel="Delete contact"
      deleteConfirmMessage="It comes off every to-do and policy it is on. The to-dos and policies stay."
    >
      <FormSection>
        <FieldRow label="Name" htmlFor="contact-name" required error={f.nameError}>
          <Input id="contact-name" value={f.name} onChange={(e) => f.setName(e.target.value)} placeholder="Mira Levi" maxLength={200} autoFocus={!contact} />
        </FieldRow>
        <FieldRow label="Role" htmlFor="contact-role">
          <Input id="contact-role" value={f.role} onChange={(e) => f.setRole(e.target.value)} placeholder="Insurance broker" maxLength={100} />
        </FieldRow>
        <FieldRow label="Phone" htmlFor="contact-phone">
          <Input id="contact-phone" type="tel" inputMode="tel" value={f.phone} onChange={(e) => f.setPhone(e.target.value)} placeholder="Optional" maxLength={60} />
        </FieldRow>
        <FieldRow label="Email" htmlFor="contact-email">
          <Input id="contact-email" type="email" inputMode="email" value={f.email} onChange={(e) => f.setEmail(e.target.value)} placeholder="Optional" maxLength={200} />
        </FieldRow>
        <FieldRow label="Office" htmlFor="contact-office">
          <Input id="contact-office" value={f.office} onChange={(e) => f.setOffice(e.target.value)} placeholder="Tel Aviv" maxLength={200} />
        </FieldRow>
      </FormSection>
      <DetailsDisclosure count={canKeepPrivate ? 3 : 2}>
        <FormSection>
          <FieldRow label="Country">
            <SearchablePicker
              options={countryOptions}
              value={f.country || ''}
              onChange={f.setCountry}
              placeholder="None"
              searchPlaceholder="Search countries"
              ariaLabel="Country"
            />
          </FieldRow>
          <FieldRow label="Notes" htmlFor="contact-notes">
            <Input id="contact-notes" value={f.notes} onChange={(e) => f.setNotes(e.target.value)} placeholder="Hours, who to ask for" maxLength={2000} />
          </FieldRow>
          {canKeepPrivate && (
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-sm text-foreground">Just me</span>
              <Switch checked={f.isPrivate} onChange={f.setPrivate} label="Just me" />
            </div>
          )}
        </FormSection>
      </DetailsDisclosure>
    </ItemFormSheet>
  );
}
