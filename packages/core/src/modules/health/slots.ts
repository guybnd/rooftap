'use client';

// Health's slots on shared screens (.docs/modules.md, section 17).
// Search: every check this person can see, by title, who it is for and notes.

import { useMemo } from 'react';
import { healthChecks$ } from '../../data/stores';
import type { GlobalHit } from '../../hooks/use-global-search-index';
import { useSlotRows } from '../../slots/rows';
import type { SearchSource } from '../../slots/types';
import type { HealthCheck } from './health';

// Row-level security keeps another person's private check off the device.
export function healthSearchHits(checks: readonly HealthCheck[]): GlobalHit[] {
  return checks
    .filter((c) => !c.deleted)
    .map((c) => ({
      section: 'health',
      sectionId: 'health',
      sectionLabel: 'Health',
      id: c.id,
      title: c.title,
      keywords: [c.person_name, c.notes].filter(Boolean).join(' '),
      href: `/health?open=${c.id}`,
    }));
}

export const healthSearchSource: SearchSource = {
  moduleId: 'health',
  useHits({ groupId, active }) {
    const checks = useSlotRows(healthChecks$, groupId, active);
    return useMemo(() => ({ hits: healthSearchHits(checks) }), [checks]);
  },
};
