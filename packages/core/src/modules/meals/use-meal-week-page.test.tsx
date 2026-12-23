// @vitest-environment jsdom
// HOUP-1111: the "This week" tab's draft and night sheet (core
// useMealWeekPage, useMealNightSheet), once for the phone and the web.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../api-client';
import { setAppToast } from '../../app-toast';
import type { Recipe } from '../../types';

const NIGHTS = ['2026-12-21', '2026-12-22'];
const state = vi.hoisted(() => ({
  week: {} as Record<string, unknown>,
  start: vi.fn(),
}));
vi.mock('./use-meal-week', () => ({ useMealWeek: () => state.week }));
vi.mock('../recipes/use-cooks', () => ({ useCooks: () => ({ enabled: true, start: state.start }) }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: () => true, server: () => true }) }));

const { useMealWeekPage, useMealNightSheet } = await import('./use-meal-week-page');

const soup = { id: 'soup', title: 'Soup', prep_minutes: 5, cook_minutes: 15 } as Recipe;
const says = { message: vi.fn(), success: vi.fn(), error: vi.fn() };
const api = (nights: unknown[], ok = true) =>
  ({ fetch: vi.fn(async () => ({ ok, json: async () => (ok ? { nights } : { error: 'No AI key' }) })) }) as unknown as ApiClient;
const open = (client: ApiClient) =>
  renderHook(() =>
    useMealWeekPage({ groupId: 'g', currentUserId: 'me', memberProfiles: { me: { name: 'Sam Lee', email: 's@x', avatar: null } }, memberIds: ['me'], api: client }),
  ).result;

beforeEach(() => {
  vi.clearAllMocks();
  setAppToast(says);
  state.week = {
    nights: [
      { date: NIGHTS[0], hint: null, entry: { recipe_id: 'soup', label: null }, cookUserId: 'me', dishes: [{ entry: { id: 'e1' }, recipe: soup, role: 'main', time: '20 min' }] },
      { date: NIGHTS[1], hint: 'Viewing at 6:30 PM', entry: null, cookUserId: null, dishes: [] },
    ],
    recipes: [soup],
    recipesById: new Map([['soup', soup]]),
    draftable: [NIGHTS[1]],
    setNight: vi.fn(),
    keepDraft: vi.fn(() => ({ kept: 1, added: 2 })),
  };
});

describe('the week page', () => {
  it('drafts, swaps a night inside the draft without saving it, then keeps the week', async () => {
    const page = open(api([{ date: NIGHTS[1], recipe_id: 'soup', label: null, reason: null }]));
    expect(page.current.canDraft).toBe(true);
    await act(() => page.current.runDraft());
    expect(page.current.draft).toEqual([{ date: NIGHTS[1], title: 'Soup', meta: ['20 min', 'Viewing at 6:30 PM'] }]);
    act(() => page.current.openNight(NIGHTS[1]));
    act(() => page.current.nightSheet.onPick({ label: 'Out' }));
    expect(page.current.draft?.[0].title).toBe('Out');
    expect(state.week.setNight).not.toHaveBeenCalled();
    act(() => page.current.keepDraft());
    expect(state.week.keepDraft).toHaveBeenCalledWith([{ date: NIGHTS[1], recipe_id: null, label: 'Out', reason: null }]);
    expect(says.success).toHaveBeenCalledWith('Kept 1 dinner, added 2 to Groceries', undefined);
    expect(page.current.draft).toBeNull();
  });

  it("shows the server's reason when it can't draft", async () => {
    const page = open(api([], false));
    await act(() => page.current.runDraft());
    expect(says.error).toHaveBeenCalledWith('No AI key', undefined);
    expect(page.current.drafting).toBe(false);
  });

  it('offers who cooks, clear and start cooking only on a planned night', () => {
    const page = open(api([]));
    act(() => page.current.openNight(NIGHTS[0]));
    expect(page.current.nightSheet.members).toEqual([{ id: 'me', name: 'Sam' }]);
    act(() => page.current.nightSheet.onStartCooking?.());
    expect(state.start).toHaveBeenCalledWith('soup');
    act(() => page.current.openNight(NIGHTS[1]));
    expect(page.current.nightSheet).toMatchObject({ members: [], onClear: undefined, onStartCooking: undefined });
  });
});

describe("the night's sheet", () => {
  const sheet = (dishes: { id: string; recipeId: string; title: string; role: 'main'; time: null }[]) => {
    const props = {
      open: true, onOpenChange: vi.fn(), date: NIGHTS[0], recipes: [soup], current: { recipeId: null, label: null, cookUserId: null },
      hint: null, members: [], onPick: vi.fn(), onCook: vi.fn(), dishes, onAddDish: vi.fn(), onRemoveDish: vi.fn(),
    };
    return { props, hook: renderHook(() => useMealNightSheet(props)).result };
  };

  it('picks and closes on an empty night; adds and removes dishes on a planned one', () => {
    const empty = sheet([]);
    act(() => empty.hook.current.tapRecipe('soup'));
    expect(empty.props.onPick).toHaveBeenCalledWith({ recipeId: 'soup' });
    expect(empty.props.onOpenChange).toHaveBeenCalledWith(false);
    const planned = sheet([{ id: 'e1', recipeId: 'soup', title: 'Soup', role: 'main', time: null }]);
    act(() => planned.hook.current.tapRecipe('soup'));
    act(() => planned.hook.current.tapRecipe('salad'));
    expect(planned.props.onRemoveDish).toHaveBeenCalledWith('e1');
    expect(planned.props.onAddDish).toHaveBeenCalledWith('salad');
    expect(planned.props.onPick).not.toHaveBeenCalled();
  });
});
