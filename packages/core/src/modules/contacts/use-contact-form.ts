'use client';

// Contacts (HOUP-839): the add and edit form's state and rules, shared by
// both apps' contact form sheets. The sheet only draws the fields.

import { useEffect, useState } from 'react';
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
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [country, setCountry] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [office, setOffice] = useState('');
  const [notes, setNotes] = useState('');
  const [isPrivate, setPrivate] = useState(false);
  const [tried, setTried] = useState(false);

  // Fresh fields each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setName(contact?.name ?? initialName);
    setRole(contact?.role ?? '');
    setCountry(contact?.country ?? '');
    setPhone(contact?.phone ?? '');
    setEmail(contact?.email ?? '');
    setOffice(contact?.office ?? '');
    setNotes(contact?.notes ?? '');
    setPrivate(contact?.private ?? false);
    setTried(false);
  }, [open, contact, initialName]);

  const input: ContactInput = { name, role, country, phone, email, office, notes, private: isPrivate };
  const nameError = tried && !name.trim() ? 'Give the contact a name' : null;

  /** Saves and says whether it did (false: no name yet). */
  const submit = () => {
    setTried(true);
    if (!contactFromInput(input)) return false;
    onSave(input);
    return true;
  };

  return {
    name, setName, role, setRole, country, setCountry, phone, setPhone, email, setEmail,
    office, setOffice, notes, setNotes, isPrivate, setPrivate, nameError, submit,
  };
}
