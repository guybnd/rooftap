'use client';

// Contacts (HOUP-839): the add and edit form's state and rules, shared by
// both apps' contact form sheets. The sheet only draws the fields.

import { liveRow, mergeEdit } from '../../data/edited-row';
import { contacts$ } from '../../data/stores/contacts-stores';
import { useItemForm } from '../../hooks/use-item-form';
import { contactFromInput, type Contact } from './contacts';
import type { ContactInput } from './use-contacts';

export function useContactForm({
  open,
  contact,
  initialName = '',
  onSave,
}: {
  open: boolean;
  /** null adds a new contact. */
  contact: Contact | null;
  /** A new contact's name, from what was typed in a picker. */
  initialName?: string;
  /** Saves the fields; called only with a name. */
  onSave: (input: ContactInput) => void;
}) {
  const { form, start, set, tried, refuse } = useItemForm(open, () => ({
    name: contact?.name ?? initialName,
    role: contact?.role ?? '',
    country: contact?.country ?? '',
    phone: contact?.phone ?? '',
    email: contact?.email ?? '',
    office: contact?.office ?? '',
    notes: contact?.notes ?? '',
    private: contact?.private ?? false,
  }));
  const { private: isPrivate, ...text } = form;

  const nameError = tried && !form.name.trim() ? 'Give the contact a name' : null;

  /** Saves and says whether it did (false: no name yet). */
  const submit = () => {
    if (!contactFromInput(form)) {
      refuse();
      return false;
    }
    onSave(contact ? mergeEdit<ContactInput>(liveRow(contacts$, contact), start, form) : form);
    return true;
  };

  return {
    ...text,
    setName: (name: string) => set({ name }),
    setRole: (role: string) => set({ role }),
    setCountry: (country: string) => set({ country }),
    setPhone: (phone: string) => set({ phone }),
    setEmail: (email: string) => set({ email }),
    setOffice: (office: string) => set({ office }),
    setNotes: (notes: string) => set({ notes }),
    isPrivate,
    setPrivate: (on: boolean) => set({ private: on }),
    nameError,
    submit,
  };
}
