import { describe, expect, it } from 'vitest';
import { bankDayLabel, groupByDay } from './up-bank';

/** groupByDay before it worked out each day's label once: a label per payment. */
function groupByDayPerRow<T extends { occurredAt: string }>(rows: readonly T[], now: Date): { label: string; rows: T[] }[] {
  const groups: { label: string; rows: T[] }[] = [];
  for (const r of rows) {
    const label = bankDayLabel(r.occurredAt, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.rows.push(r);
    else groups.push({ label, rows: [r] });
  }
  return groups;
}

describe('groupByDay', () => {
  it('groups exactly as a label per payment did, across days, months and years', () => {
    const now = new Date(2026, 11, 20, 15, 30);
    const rows: { id: number; occurredAt: string }[] = [];
    // Newest first: several payments a day, around midnight, back over a year boundary.
    for (let day = 0; day < 420; day += 3) {
      for (const hour of [23, 12, 0]) {
        rows.push({ id: rows.length, occurredAt: new Date(2026, 11, 20 - day, hour, 59).toISOString() });
      }
    }
    expect(groupByDay(rows, now)).toEqual(groupByDayPerRow(rows, now));
    expect(groupByDay(rows, now)[0].label).toBe('Today');
  });

  it('keeps a day that comes back later in the list as its own group, as before', () => {
    const now = new Date(2026, 11, 20, 15, 30);
    const today = new Date(2026, 11, 20, 9).toISOString();
    const yesterday = new Date(2026, 11, 19, 9).toISOString();
    const rows = [{ occurredAt: today }, { occurredAt: yesterday }, { occurredAt: today }];
    expect(groupByDay(rows, now)).toEqual(groupByDayPerRow(rows, now));
    expect(groupByDay(rows, now).map((g) => g.label)).toEqual(['Today', 'Yesterday', 'Today']);
  });
});
