import { describe, expect, it } from 'vitest';
import type { CareJob } from './home-care';
import { careKpis, careWear, careYearStrip } from './care-dashboard';

const TODAY = '2026-12-04';

function job(over: Partial<CareJob> = {}): CareJob {
  return {
    id: 'j1', group_id: 'g1', title: 'Filters', area: 'climate', room: null, suggestion_id: null, state: 'active',
    every_n: 3, every_unit: 'month', season_month: null, next_due: '2027-01-04', last_done: '2026-10-04',
    assigned_to: null, remind: true, remind_days_before: 0, notes: null, done_log: [], created_by: null,
    created_at: 'x', updated_at: 'x', deleted: false, ...over,
  };
}

describe('careWear', () => {
  it('measures from the last done date to the due date', () => {
    const w = careWear(job(), TODAY)!;
    expect(w.tone).toBe('ok');
    expect(w.worn).toBeCloseTo(61 / 92, 2);
  });
  it('is full and overdue past the due date, soon within two weeks', () => {
    expect(careWear(job({ next_due: '2026-12-01' }), TODAY)).toEqual({ worn: 1, tone: 'overdue' });
    expect(careWear(job({ next_due: '2026-12-10' }), TODAY)?.tone).toBe('soon');
  });
  it('steps back one interval when never done, and gives null with no date', () => {
    expect(careWear(job({ last_done: null, next_due: '2027-03-04' }), TODAY)?.worn).toBeCloseTo(0, 1);
    expect(careWear(job({ next_due: null }), TODAY)).toBeNull();
  });
});

describe('careKpis and careYearStrip', () => {
  const log = [
    { on: '2026-06-01', by: 'a', prev_due: '2026-06-01' },
    { on: '2026-09-20', by: 'b', prev_due: '2026-09-01' },
    { on: '2026-11-02', by: 'a', prev_due: '2026-11-01' },
    { on: '2026-12-01', by: 'a', prev_due: '2026-12-03' },
    { on: '2025-01-01', by: 'b', prev_due: '2025-01-01' },
  ];
  const jobs = [job({ done_log: log })];
  it('counts on-time share, who did what and the streak', () => {
    expect(careKpis(jobs, TODAY)).toEqual({
      onTimePercent: 75,
      doneThisYear: 4,
      doneBy: [{ by: 'a', count: 3 }, { by: 'b', count: 1 }],
      streak: 2,
    });
  });
  it('puts each done job in its week', () => {
    const { weeks } = careYearStrip(jobs, TODAY);
    expect(weeks).toHaveLength(52);
    expect(weeks.reduce((a, b) => a + b, 0)).toBe(4);
    expect(weeks[51]).toBe(1);
  });
});
