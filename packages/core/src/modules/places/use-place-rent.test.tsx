// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { todayISO } from '../../date-utils';
import type { Place } from './places';
import type { PlaceApi } from './use-places';
import { usePlaceRent } from './use-place-rent';

const month = `${todayISO().slice(0, 7)}-01`;
const place = { id: 'p', role: 'we_pay' } as unknown as Place;

function api(row: { status: string; came_in_on: string | null } | null) {
  return {
    view: { cells: [{ month, label: 'This month', description: 'Not in yet' }] },
    rentRow: () => row,
    logRent: vi.fn(),
    clearRent: vi.fn(),
  };
}

describe('usePlaceRent', () => {
  it('logs this month, and takes it back', () => {
    const none = api(null);
    const { result, rerender } = renderHook(({ a }) => usePlaceRent(a as unknown as PlaceApi, place), { initialProps: { a: none } });
    expect(result.current.title).toBe('Rent paid this year');
    expect(result.current.month).toBeNull();
    act(() => result.current.log());
    expect(result.current.month).toMatchObject({ month, status: 'missing', day: null });
    result.current.month?.setStatus('in' as never);
    expect(none.logRent).toHaveBeenCalledWith(month, 'in', expect.stringMatching(/^\d{4}-\d\d-\d\d$/));

    const logged = api({ status: 'in', came_in_on: `${month.slice(0, 8)}01` });
    rerender({ a: logged });
    expect(result.current.month?.day?.value).toBe(month);
    result.current.month?.day?.onChange('');
    expect(logged.logRent).toHaveBeenCalledWith(month, 'in', null);
    result.current.month?.setStatus('missing');
    expect(logged.clearRent).toHaveBeenCalledWith(month);
    act(() => result.current.pick({ month } as never));
    expect(result.current.month).toBeNull();
  });
});
