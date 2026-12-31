'use client';

// One check's sheet, for both apps: the booking being typed under the Book
// button. The page's hook (use-health.ts) does the writes.

import { useState } from 'react';
import { addDaysISO, todayISO } from '../../date-utils';
import type { HealthCheck } from './health';

/** A visit's time until another is picked. */
const FIRST_TIME = '09:00';

export function useHealthBooking(check: HealthCheck | null, save: (on: string | null, time: string | null) => void) {
  const [draft, setDraft] = useState<{ id: string; on: string; time: string | null } | null>(null);
  // Another check's sheet never opens with this one's booking half typed.
  const mine = draft && draft.id === check?.id ? draft : null;
  return {
    open: !!mine,
    day: mine?.on ?? '',
    time: mine?.time ?? null,
    /** Opens the panel, or closes it again. */
    toggle: () => check && setDraft(mine ? null : { id: check.id, on: check.booked_on ?? addDaysISO(todayISO(), 7), time: check.booked_time }),
    setDay: (on: string) => mine && on && setDraft({ ...mine, on }),
    setTime: (time: string) => mine && setDraft({ ...mine, time }),
    addTime: () => mine && setDraft({ ...mine, time: FIRST_TIME }),
    dropTime: () => mine && setDraft({ ...mine, time: null }),
    save: () => {
      if (mine) save(mine.on, mine.time);
      setDraft(null);
    },
    /** Takes the booking off, when there is one. */
    clear: check?.booked_on
      ? () => {
          save(null, null);
          setDraft(null);
        }
      : undefined,
  };
}
