'use client';

// Insurance's slots on shared screens (.docs/modules.md, section 17).
// Search: every policy, by title, provider and policy number. The renewal
// reminder is a household task, so Home's agenda and the calendar show it
// through Tasks with no slot of their own.

import { useMemo } from 'react';
import { insurancePolicies$ } from '../../data/stores';
import type { GlobalHit } from '../../hooks/use-global-search-index';
import { useSlotRows } from '../../slots/rows';
import type { SearchSource } from '../../slots/types';
import type { InsurancePolicy } from './insurance';

export function insuranceSearchHits(policies: readonly InsurancePolicy[]): GlobalHit[] {
  return policies
    .filter((p) => !p.deleted && p.status === 'active')
    .map((p) => ({
      section: 'insurance',
      sectionId: 'insurance',
      sectionLabel: 'Insurance',
      id: p.id,
      title: p.title,
      keywords: [p.provider, p.policy_number, p.notes].filter(Boolean).join(' '),
      href: `/insurance?policy=${p.id}`,
    }));
}

export const insuranceSearchSource: SearchSource = {
  moduleId: 'insurance',
  useHits({ groupId, active }) {
    const policies = useSlotRows(insurancePolicies$, groupId, active);
    return useMemo(() => ({ hits: insuranceSearchHits(policies) }), [policies]);
  },
};
