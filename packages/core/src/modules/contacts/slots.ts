'use client';

// Contacts's slots on shared screens (.docs/modules.md, section 17).
// Search: every contact this person can see, by name, role, phone, email,
// office and notes.

import { useMemo } from 'react';
import { contacts$ } from '../../data/stores';
import type { GlobalHit } from '../../hooks/use-global-search-index';
import { useSlotRows } from '../../slots/rows';
import type { SearchSource } from '../../slots/types';
import type { Contact } from './contacts';

// Row-level security keeps another person's "Just me" contact off the device.
export function contactsSearchHits(items: readonly Contact[]): GlobalHit[] {
  return items
    .filter((c) => !c.deleted)
    .map((c) => ({
      section: 'contacts',
      sectionId: 'contacts',
      sectionLabel: 'Contacts',
      id: c.id,
      title: c.name,
      keywords: [c.role, c.phone, c.email, c.office, c.notes].filter(Boolean).join(' '),
      href: `/contacts?open=${c.id}`,
    }));
}

export const contactsSearchSource: SearchSource = {
  moduleId: 'contacts',
  useHits({ groupId, active }) {
    const items = useSlotRows(contacts$, groupId, active);
    return useMemo(() => ({ hits: contactsSearchHits(items) }), [items]);
  },
};
