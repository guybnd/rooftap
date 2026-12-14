'use client';

// Places module (HOUP-836): the household's places and the rent month log.
// Local-first like every group store, so the screen works with no signal.

import { createGroupStore } from '../create-group-store';
import type { Place, PlaceRentMonth } from '../../modules/places/places';

export const places$ = createGroupStore<Place>({
  collection: 'places',
  storageName: 'places',
  requiredFields: ['name'],
});

export const placeRentMonths$ = createGroupStore<PlaceRentMonth>({
  collection: 'place_rent_months',
  storageName: 'place_rent_months',
  requiredFields: ['place_id', 'month', 'status'],
});
