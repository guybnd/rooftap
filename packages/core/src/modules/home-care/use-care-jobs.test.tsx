// @vitest-environment jsdom
// The Undo in the "Done. Next: ..." toast runs in the render from before the
// job was marked done. It used to look the job up in that render's list and
// take back the finish before the one it was shown for.
import { observable, type Observable } from '@legendapp/state';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CareJob } from './home-care';

const store = vi.hoisted(() => ({}) as { rows$: Observable<Record<string, never>> });
vi.mock('../../data/stores/care-jobs-store', () => ({ careJobs$: () => store.rows$ }));
vi.mock('../../data/create-group-store', async (original) => ({ ...(await original<object>()), useReconnectSync: () => {} }));

// eslint-disable-next-line import/first
import { useCareJobs } from './use-care-jobs';

const gutters = {
  id: 'j', group_id: 'g', title: 'Clear the gutters', state: 'active', every_n: 6, every_unit: 'month', season_month: null,
  last_done: '2026-07-14', next_due: '2027-01-11',
  done_log: [{ on: '2026-01-12', by: 'ava', prev_due: '2026-01-10' }, { on: '2026-07-14', by: 'noa', prev_due: '2026-07-14' }],
  deleted: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
} as unknown as CareJob;
const row = () => (store.rows$.peek() as unknown as Record<string, CareJob>).j;

// A date is written with its year only when that is not this year, so the day is fixed.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 12) });
  store.rows$ = observable({ j: structuredClone(gutters) }) as never;
});
afterEach(() => vi.useRealTimers());

it('undo after Done brings back the due date, the last done day and every log entry', () => {
  const { result } = renderHook(() => useCareJobs('g', 'ava', null));
  let undo = () => {};
  act(() => {
    undo = result.current.markDone('j', '2026-12-23')!.undo;
  });
  expect(row()).toMatchObject({ last_done: '2026-12-23', next_due: '2027-06-23' });
  expect(row().done_log).toHaveLength(3);
  act(() => undo());
  expect(row()).toMatchObject({ last_done: gutters.last_done, next_due: gutters.next_due, done_log: gutters.done_log });
});

it('undo works for a job never done before', () => {
  store.rows$ = observable({ j: { ...structuredClone(gutters), last_done: null, done_log: [] } }) as never;
  const { result } = renderHook(() => useCareJobs('g', 'ava', null));
  act(() => result.current.markDone('j', '2026-12-23')!.undo());
  expect(row()).toMatchObject({ last_done: null, next_due: '2027-01-11', done_log: [] });
});

it('the toast names the date that was saved, not one interval from today', () => {
  store.rows$ = observable({ j: { ...structuredClone(gutters), every_n: 1, every_unit: 'year', season_month: 11, next_due: '2026-11-01', last_done: null, done_log: [] } }) as never;
  const { result } = renderHook(() => useCareJobs('g', 'ava', null));
  let message = '';
  act(() => void (message = result.current.markDone('j', '2026-10-23')!.message));
  expect(row().next_due).toBe('2027-11-01');
  expect(message).toBe('Done. Next: Nov 2027');
  expect(result.current.markDone('gone')).toBeNull();
});

it('two menu actions in one render count from each other', () => {
  const { result } = renderHook(() => useCareJobs('g', 'ava', null));
  const { snooze } = result.current;
  act(() => {
    snooze('j', 7);
    snooze('j', 7);
  });
  expect(row().next_due).toBe('2027-01-25');
});
