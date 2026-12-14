'use client';

// Places module (HOUP-836): the household's places, what is assigned to them
// (shared with Cars, HOUP-873) and the rent month log. Local-first like every
// group store, so the screen works with no signal. A link can vanish from this
// person's view when its to-do or policy goes "Just me" (row-level security),
// hence privateRows.

import { createGroupStore } from '../create-group-store';
import type { AssetLink, Place, PlaceRentMonth } from '../../modules/places/places';

export const places$ = createGroupStore<Place>({
  collection: 'places',
  storageName: 'places',
  requiredFields: ['name'],
});

export const assetLinks$ = createGroupStore<AssetLink>({
  collection: 'asset_links',
  storageName: 'asset_links',
  requiredFields: ['asset_type', 'asset_id', 'entity_type', 'entity_id'],
  privateRows: true,
});

export const placeRentMonths$ = createGroupStore<PlaceRentMonth>({
  collection: 'place_rent_months',
  storageName: 'place_rent_months',
  requiredFields: ['place_id', 'month', 'status'],
});
