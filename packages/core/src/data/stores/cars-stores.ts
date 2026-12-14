'use client';

// Cars module (HOUP-873): the household's cars. What is assigned to a car
// lives in assetLinks$ (asset-links-stores.ts), shared with Places.
// Local-first like every group store, so the screen works with no signal.

import { createGroupStore } from '../create-group-store';
import type { Car } from '../../modules/cars/cars';

export const cars$ = createGroupStore<Car>({
  collection: 'cars',
  storageName: 'cars',
  requiredFields: ['name'],
});
