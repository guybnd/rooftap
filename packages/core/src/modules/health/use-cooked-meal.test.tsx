// @vitest-environment jsdom
// "Finished cooking": what is asked, what goes to the phone, and a no that stays.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureLocalPrefs } from '../../local-prefs';
import type { PhoneHealth } from './phone-health';

const cook = vi.hoisted(() => ({ tell: null as null | ((c: unknown) => void) }));
const says = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('../../app-toast', () => ({ appToast: says }));
vi.mock('../recipes/use-cooks', () => ({
  onCooked: (l: (c: unknown) => void) => {
    cook.tell = l;
    return () => void (cook.tell = null);
  },
}));
import { useCookedMeal } from './use-cooked-meal';

const steak = { kcal: 640, protein_g: 46, carbs_g: 52, fat_g: 28, from: 'estimate' };
const ready = (nutrition: unknown = steak) => act(async () => cook.tell?.({ session: { id: 'c1' }, recipe: { title: 'Steak and potatoes', nutrition } }));
const pretend = (may = true, status = 'ready') => ({ name: 'Health Connect', status: vi.fn(async () => status), askMeals: vi.fn(async () => may), addMeal: vi.fn(async () => {}) });
const show = (phone: ReturnType<typeof pretend> | null, on = true) => renderHook(() => useCookedMeal(phone as unknown as PhoneHealth | null, on)).result;

beforeEach(() => {
  const kept = new Map<string, string>();
  configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
  vi.clearAllMocks();
});

describe('a cooked meal', () => {
  it('goes to the phone with Done, as one serving', async () => {
    const phone = pretend();
    const r = show(phone);
    expect(r.current.open).toBe(false);
    await ready();
    expect(r.current).toMatchObject({ open: true, title: 'Finished cooking', line: 'Steak and potatoes, about 640 kcal', label: 'Add my serving to Health Connect', add: true });
    expect(phone.addMeal).not.toHaveBeenCalled();
    await act(async () => r.current.done());
    expect(phone.addMeal).toHaveBeenCalledWith({ id: 'c1', name: 'Steak and potatoes', kcal: 640, protein_g: 46, carbs_g: 52, fat_g: 28, at: expect.any(Date) });
    expect(says.success).toHaveBeenCalledWith('Added to Health Connect');
    expect(r.current.open).toBe(false);
  });

  it('is not asked again after a no', async () => {
    const phone = pretend();
    const r = show(phone);
    await ready();
    act(() => r.current.setAdd(false));
    await act(async () => r.current.done());
    expect(phone.askMeals).not.toHaveBeenCalled();
    await ready();
    expect(r.current.open).toBe(false);
  });

  it('adds nothing when the phone says no', async () => {
    const phone = pretend(false);
    const r = show(phone);
    await ready();
    await act(async () => r.current.done());
    expect(phone.addMeal).not.toHaveBeenCalled();
    expect(says.error).toHaveBeenCalled();
    await ready();
    expect(r.current.open).toBe(false);
  });

  it('is quiet with no numbers, no store, or the feature off', async () => {
    const r = show(pretend());
    await ready(null);
    expect(r.current.open).toBe(false);
    const gone = show(pretend(true, 'missing'));
    await ready();
    expect(gone.current.open).toBe(false);
    cook.tell = null;
    show(null);
    show(pretend(), false);
    expect(cook.tell).toBeNull();
  });
});
