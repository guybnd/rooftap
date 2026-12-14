'use client';

// Places's slots on shared screens (.docs/modules.md, section 17).
// Search: every place, by name and country.

import { useMemo } from 'react';
import { places$ } from '../../data/stores';
import type { GlobalHit } from '../../hooks/use-global-search-index';
import { useSlotRows } from '../../slots/rows';
import type { SearchSource } from '../../slots/types';
import type { Place } from './places';
import { countryName } from '../insurance/insurance';

export function placesSearchHits(items: readonly Place[]): GlobalHit[] {
  return items
    .filter((i) => !i.deleted)
    .map((i) => ({
      section: 'places',
      sectionId: 'places',
      sectionLabel: 'Places',
      id: i.id,
      title: i.name,
      keywords: i.country ? `${i.country} ${countryName(i.country)}` : '',
      href: `/places?open=${i.id}`,
    }));
}

export const placesSearchSource: SearchSource = {
  moduleId: 'places',
  useHits({ groupId, active }) {
    const items = useSlotRows(places$, groupId, active);
    return useMemo(() => ({ hits: placesSearchHits(items) }), [items]);
  },
};
