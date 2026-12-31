'use client';

// Health's slots on shared screens (.docs/modules.md, section 17).
// The calendar: each booked visit, which opens its check. Search: every check
// this person can see, by title, who it is for and notes. Home needs no source:
// the reminder to book is a to-do in its feed (`aboutSub` in the manifest).

import { useMemo } from 'react';
import { healthChecks$ } from '../../data/stores';
import type { GlobalHit } from '../../hooks/use-global-search-index';
import { useSlotRows } from '../../slots/rows';
import type { CalendarEntry, CalendarRange, CalendarSource, SearchSource } from '../../slots/types';
import type { HealthCheck } from './health';

const healthHref = (id: string) => `/health?open=${id}`;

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
      href: healthHref(c.id),
    }));
}

export const healthSearchSource: SearchSource = {
  moduleId: 'health',
  useHits({ groupId, active }) {
    const checks = useSlotRows(healthChecks$, groupId, active);
    return useMemo(() => ({ hits: healthSearchHits(checks) }), [checks]);
  },
};

/** The booked visits in range. A visit opens its check, with the referral on it. */
export function healthCalendarEntries(checks: readonly HealthCheck[], range: CalendarRange): CalendarEntry[] {
  return checks.flatMap((c) => {
    if (c.deleted || c.state !== 'active' || !c.booked_on || c.booked_on < range.from || c.booked_on > range.to) return [];
    return [
      {
        key: `health-${c.id}`,
        moduleId: 'health',
        date: c.booked_on,
        time: c.booked_time,
        title: c.person_name?.trim() ? `${c.title} (${c.person_name.trim()})` : c.title,
        subtitle: 'Checkup',
        category: 'medical',
        standsFor: `health-reminder:${c.id}:visit:${c.booked_on}`,
        href: healthHref(c.id),
      },
    ];
  });
}

export const healthCalendarSource: CalendarSource = {
  moduleId: 'health',
  feature: 'calendar.health',
  useEntries({ groupId, range }) {
    const checks = useSlotRows(healthChecks$, groupId, true);
    return useMemo(() => healthCalendarEntries(checks, range), [checks, range]);
  },
};
