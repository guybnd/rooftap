'use client';

// The rent grid on a place's page, for both apps: the month that is open and
// what its chips and date change.

import { useState } from 'react';
import { useToday } from '../../hooks/use-today';
import { rentDefaultDay, rentLastDay, type Place, type RentCell, type RentStatus } from './places';
import type { PlaceApi } from './use-places';

export function usePlaceRent(api: PlaceApi, place: Place | null) {
  const [monthKey, setMonthKey] = useState<string | null>(null);
  const today = useToday();
  // Read fresh from the grid, so the open month's words follow each change.
  const cell: RentCell | null = api.view?.cells.find((c) => c.month === monthKey) ?? null;
  const row = cell ? api.rentRow(cell.month) : null;
  return {
    title: place?.role === 'we_pay' ? 'Rent paid this year' : 'Rent this year',
    /** "Log" opens this month. */
    log: () => setMonthKey(`${today.slice(0, 7)}-01`),
    pick: (c: RentCell) => setMonthKey(monthKey === c.month ? null : c.month),
    month: cell && {
      month: cell.month,
      label: cell.label,
      description: cell.description,
      status: (row?.status ?? 'missing') as RentStatus | 'missing',
      setStatus: (status: RentStatus | 'missing') => {
        if (status === 'missing') api.clearRent(cell.month);
        else api.logRent(cell.month, status, rentDefaultDay(cell.month, status, row?.came_in_on, today));
      },
      /** "Came in on", once the month is in or late. */
      day: row && {
        value: row.came_in_on ?? '',
        onChange: (day: string) => api.logRent(cell.month, row.status, day || null),
        min: cell.month,
        max: rentLastDay(cell.month, row.status, today),
      },
    },
  };
}
