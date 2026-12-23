// @vitest-environment jsdom
// Every settings hook shows a change at once and saves it behind it. A save the
// server refused puts the stored value back, in each of them.
import { act, renderHook } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { UserSettings } from './types';

vi.mock('./modules-store', () => ({ useModules: () => ({ server: () => true }) }));
vi.mock('./data/store-environment', async (original) => ({ ...(await original<object>()), getStoreEnvironment: () => ({ supabase: {} }) }));
vi.mock('./modules/groceries/custom-aisles', () => ({ fetchCustomAisles: async () => [] }));

const { useCostsGoal } = await import('./modules/costs/use-costs-goal');
const { useGroceriesSettings } = await import('./modules/groceries/use-groceries-settings');
const { useDaysSetting } = await import('./use-days-setting');
const { useMorningSummary } = await import('./use-morning-summary');
const { useRentBudget } = await import('./use-rent-budget');
const { SETTING_NOT_SAVED, configureSettingNotSaved, configureSettingsApp } = await import('./use-user-setting');

let sent: Record<string, unknown>[];
let fails: boolean;
const said = vi.fn();
const client = () =>
  ({
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    from: () => ({
      upsert: async ({ user_id: _u, updated_at: _t, ...patch }: Record<string, unknown>) => {
        sent.push(patch);
        return { error: fails ? { message: 'refused' } : null };
      },
    }),
  }) as unknown as SupabaseClient;
const app = { client, refresh: async () => {} };

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  fails = false;
  said.mockClear();
  configureSettingNotSaved(said);
  configureSettingsApp(() => app);
});
afterEach(() => vi.useRealTimers());

const stored = {
  costs_budget_monthly: 400000,
  rent_min: 700,
  rent_max: 900,
  reminder_lead_days: 14,
  morning_summary: true,
  morning_summary_at: '07:00',
  grocery_aisle_order: ['dairy_eggs', 'produce'],
  grocery_aisle_units: { dairy_eggs: 'L' },
} as unknown as UserSettings;

interface Case {
  /** Draws the hook, and gives what it shows and one change to make. */
  hook: () => { shows: unknown; change: () => void };
  sends: Record<string, unknown>;
}
const cases: Record<string, Case> = {
  'the monthly goal': {
    hook: () => {
      const s = useCostsGoal(stored);
      return { shows: s.draft, change: () => { s.change('5'); s.change('5000'); } };
    },
    sends: { costs_budget_monthly: 500000 },
  },
  'the rent budget': {
    hook: () => {
      const s = useRentBudget(stored);
      return { shows: s.max, change: () => s.changeMax('950') };
    },
    sends: { rent_min: 700, rent_max: 950 },
  },
  'the reminder lead time': {
    hook: () => {
      const s = useDaysSetting(stored, 'reminder_lead_days', { fallback: 14, min: 0 });
      return { shows: s.days, change: () => s.changeDays('3') };
    },
    sends: { reminder_lead_days: 3 },
  },
  'the morning summary': {
    hook: () => {
      const s = useMorningSummary(stored);
      return { shows: s.prefs.on, change: () => s.change({ on: false }) };
    },
    sends: { morning_summary: false },
  },
  'the aisle order': {
    hook: () => {
      const s = useGroceriesSettings(stored, null);
      return { shows: s.order.slice(0, 2).join(), change: () => s.move('produce', -1) };
    },
    sends: { grocery_aisle_order: expect.arrayContaining(['produce', 'dairy_eggs']) },
  },
  'an aisle unit': {
    hook: () => {
      const s = useGroceriesSettings(stored, null);
      return { shows: s.units.dairy_eggs, change: () => s.setUnit('dairy_eggs', 'ml') };
    },
    sends: { grocery_aisle_units: { dairy_eggs: 'ml' } },
  },
};

for (const [name, { hook, sends }] of Object.entries(cases)) {
  it(`saves ${name} once, and puts the stored value back when that is refused`, async () => {
    const { result } = renderHook(hook);
    const before = result.current.shows;
    act(() => result.current.change());
    const after = result.current.shows;
    expect(after).not.toEqual(before);
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(sent).toEqual([sends]);
    expect(result.current.shows).toEqual(after);

    const again = renderHook(hook);
    fails = true;
    act(() => again.result.current.change());
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(again.result.current.shows).toEqual(before);
    expect(said).toHaveBeenCalledWith(SETTING_NOT_SAVED);
  });
}
