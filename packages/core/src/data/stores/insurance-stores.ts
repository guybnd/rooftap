'use client';

// Insurance module: the household's policies. Local-first like every group
// store, so the screen works with no signal.

import { createGroupStore } from '../create-group-store';
import type { InsurancePolicy } from '../../modules/insurance/insurance';

export const insurancePolicies$ = createGroupStore<InsurancePolicy>({
  collection: 'insurance_policies',
  storageName: 'insurance_policies',
});
