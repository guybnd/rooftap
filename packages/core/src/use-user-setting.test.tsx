// @vitest-environment jsdom
// A setting that failed to save looked saved until the next reload, and one
// picked just before leaving the panel was never saved at all.
import { act, renderHook } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CostInsightMarks } from './modules/money-insights/cost-insights';
import { useInsightMarks } from './modules/money-insights/use-cost-insights';
import { useScreenPanels } from './use-screen-panels';
import { SETTING_NOT_SAVED, configureSettingNotSaved, configureSettingsApp, useSettingsSave, useUserSetting } from './use-user-setting';

let sent: Record<string, unknown>[];
let fails: boolean;
const said = vi.fn();
const refresh = vi.fn(async () => {});
const client = () =>
  ({
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    from: () => ({
      upsert: async ({ user_id: _u, updated_at: _t, ...patch }: Record<string, unknown>) => {
        sent.push(patch);
        return { error: fails ? { message: 'server error' } : null };
      },
    }),
  }) as unknown as SupabaseClient;

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  fails = false;
  said.mockClear();
  refresh.mockClear();
  configureSettingNotSaved(said);
  configureSettingsApp(() => ({ client, refresh }));
});
afterEach(() => vi.useRealTimers());

const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

describe('useUserSetting', () => {
  it('puts the stored value back and says so when the save fails', async () => {
    fails = true;
    const { result } = renderHook(() => useUserSetting('morning_summary', true));
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    await settle();
    expect(result.current[0]).toBe(true);
    expect(said).toHaveBeenCalledWith(SETTING_NOT_SAVED);
  });

  it('keeps the new value and reloads the cache when it saved', async () => {
    const { result } = renderHook(() => useUserSetting('morning_summary', true));
    act(() => result.current[1](false));
    await settle();
    expect(result.current[0]).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(said).not.toHaveBeenCalled();
  });

  it('counts a client that is not there yet as a failed save', async () => {
    const none = () => {
      throw new Error('not signed in');
    };
    configureSettingsApp(() => ({ client: none, refresh }));
    const { result } = renderHook(() => useUserSetting('morning_summary', true));
    act(() => result.current[1](false));
    await settle();
    expect(result.current[0]).toBe(true);
    expect(said).toHaveBeenCalledTimes(1);
  });
});

describe('a choice kept by a screen', () => {
  const notSaved = async () => false;

  it('brings the stored panels back when the save fails', async () => {
    const panels = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] as unknown as Parameters<typeof useScreenPanels>[1];
    const { result } = renderHook(() => useScreenPanels('costs', panels, null, notSaved));
    act(() => result.current.toggle('a'));
    expect(result.current.shown('a')).toBe(false);
    await settle();
    expect(result.current.shown('a')).toBe(true);
  });

  it('brings the stored money marks back when the save fails', async () => {
    const stored = { hidden: ['x'] } as unknown as CostInsightMarks;
    const { result } = renderHook(() => useInsightMarks(stored, notSaved));
    act(() => result.current[1](() => ({})));
    expect(result.current[0]).toEqual({});
    await settle();
    expect(result.current[0]).toEqual(stored);
  });
});

describe('useSettingsSave with a delay', () => {
  it('saves once, with the last value of every field changed meanwhile', async () => {
    const { result } = renderHook(() => useSettingsSave({ client, refresh }));
    act(() => {
      void result.current.save({ rent_min: 1 }, 700);
      void result.current.save({ rent_min: 100 }, 700);
      void result.current.save({ rent_max: 500 }, 700);
    });
    await act(async () => void (await vi.advanceTimersByTimeAsync(700)));
    expect(sent).toEqual([{ rent_min: 100, rent_max: 500 }]);
  });

  it('leaving the panel within the delay saves once', async () => {
    const { result, unmount } = renderHook(() => useSettingsSave({ client, refresh }));
    act(() => void result.current.save({ morning_summary_at: '06:30' }, 700));
    unmount();
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toEqual([{ morning_summary_at: '06:30' }]);
  });

  it('cancel drops what waits', async () => {
    const { result, unmount } = renderHook(() => useSettingsSave({ client, refresh }));
    act(() => void result.current.save({ appointment_duration_minutes: 20 }, 700));
    act(() => result.current.cancel());
    unmount();
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toEqual([]);
  });

  it('sends in the order the changes were made', async () => {
    const { result } = renderHook(() => useSettingsSave({ client, refresh }));
    act(() => {
      void result.current.save({ rent_min: 1 }, 700);
      void result.current.save({ morning_summary: false });
      void result.current.save({ morning_summary: true });
    });
    await settle();
    expect(sent).toEqual([{ rent_min: 1 }, { morning_summary: false }, { morning_summary: true }]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('reloads the cache for the change that saved when a later one failed', async () => {
    const { result } = renderHook(() => useSettingsSave({ client, refresh }));
    act(() => {
      void result.current.save({ rent_min: 1 }).then(() => (fails = true));
      void result.current.save({ rent_max: 2 });
    });
    await settle();
    expect(result.current.failed).toBe(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
