'use client';

// Contacts module (HOUP-839): the household's contacts and their links to
// items. Local-first like every group store, so the screen works with no
// signal. Both can vanish from this person's view when a contact or an item
// goes "Just me" (row-level security), hence privateRows.

import { createGroupStore } from '../create-group-store';
import type { Contact, ContactLink } from '../../modules/contacts/contacts';

export const contacts$ = createGroupStore<Contact>({
  collection: 'contacts',
  storageName: 'contacts',
  requiredFields: ['name'],
  privateRows: true,
});

export const contactLinks$ = createGroupStore<ContactLink>({
  collection: 'contact_links',
  storageName: 'contact_links',
  requiredFields: ['contact_id', 'entity_type', 'entity_id'],
  privateRows: true,
});
