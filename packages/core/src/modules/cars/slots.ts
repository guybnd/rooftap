'use client';

// Cars's slots on shared screens (.docs/modules.md, section 17).
// Search: every car, by name and plate.

import { useMemo } from 'react';
import { cars$ } from '../../data/stores';
import type { GlobalHit } from '../../hooks/use-global-search-index';
import { useSlotRows } from '../../slots/rows';
import type { SearchSource } from '../../slots/types';
import type { Car } from './cars';

export function carsSearchHits(items: readonly Car[]): GlobalHit[] {
  return items
    .filter((i) => !i.deleted)
    .map((i) => ({
      section: 'cars',
      sectionId: 'cars',
      sectionLabel: 'Cars',
      id: i.id,
      title: i.name,
      keywords: i.plate ?? '',
      href: `/cars?open=${i.id}`,
    }));
}

export const carsSearchSource: SearchSource = {
  moduleId: 'cars',
  useHits({ groupId, active }) {
    const items = useSlotRows(cars$, groupId, active);
    return useMemo(() => ({ hits: carsSearchHits(items) }), [items]);
  },
};
