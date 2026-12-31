// @vitest-environment jsdom
// HOUP-1111: the Recipes list, its filters and its scan (core useRecipesPage),
// and one recipe's page (useRecipePage), once for the phone and the web.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../api-client';
import { setAppToast } from '../../app-toast';
import type { GroceryItem, Recipe, RecipeIngredient } from '../../types';

type Rows = Record<string, unknown[]>;
const state = vi.hoisted(() => ({
  ids: 0,
  rows: {} as Rows,
  groceries: true,
  answered: true,
  writes: {} as Record<string, { writeRow: ReturnType<typeof vi.fn>; patchRow: ReturnType<typeof vi.fn>; softDeleteRow: ReturnType<typeof vi.fn> }>,
  upload: vi.fn(async (_: unknown) => ({ id: 'doc' })),
  link: vi.fn(async (_: unknown) => {}),
}));
const store = (name: string) => () => ({ name, peek: () => Object.fromEntries((state.rows[name] ?? []).map((r) => [(r as { id: string }).id, r])) });
vi.mock('../../data/stores', () => ({
  recipes$: store('recipes'),
  recipeIngredients$: store('ingredients'),
  groceryItems$: store('items'),
  recipeStaples$: store('staples'),
  ingredientAliases$: store('aliases'),
}));
vi.mock('../../data/create-group-store', () => ({
  useReconnectSync: () => {},
  useStoreHelpers: (s: { name: string }) => (state.writes[s.name] ??= { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() }),
}));
const NONE: unknown[] = [];
vi.mock('../../data/use-rows', () => ({
  useRows: (s: { name: string }) => state.rows[s.name] ?? NONE,
  readableRows: (r: object) => Object.values(r ?? {}),
}));
vi.mock('../../data/use-store-loaded', () => ({ useStoreLoaded: () => true, useStoreAnswered: () => state.answered }));
vi.mock('../../data/store-environment', async (original) => ({ ...(await original<object>()), getStoreEnvironment: () => ({ supabase: {} }), envRandomUUID: () => `id-${++state.ids}` }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: () => state.groceries, server: () => true }) }));
vi.mock('../documents/documents', () => ({
  uploadDocument: state.upload,
  linkDocument: state.link,
  listDocumentsForEntity: async () => [],
  deleteDocument: async () => {},
  validateDocumentMeta: ({ sizeBytes }: { sizeBytes: number }) => (sizeBytes > 100 ? 'File is too large.' : null),
}));
vi.mock('@legendapp/state/react', () => ({ use$: () => (state.rows.recipes ?? [])[0] ?? null }));
vi.mock('./use-cooks', () => ({ useCooks: () => ({ enabled: false, cookForRecipe: () => null, start: vi.fn() }) }));

const { useRecipesPage } = await import('./use-recipes-page');
const { useRecipePage } = await import('./use-recipe-page');

const recipe = (id: string, over: Partial<Recipe> = {}) =>
  ({ id, group_id: 'g', title: id, cuisines: [], method: null, draft: false, deleted: false, ...over }) as Recipe;
const line = (id: string, recipe_id: string, over: Partial<RecipeIngredient> = {}) =>
  ({ id, recipe_id, group_id: 'g', name: id, item_name: null, quantity: null, unit: null, position: 0, deleted: false, ...over }) as RecipeIngredient;
const item = (name: string, status: GroceryItem['status']) => ({ id: `item-${name}`, group_id: 'g', name, status, deleted: false }) as GroceryItem;

const photo = { dataUrl: 'data:,x', filename: 'page.jpg', upload: { filename: 'page.jpg', mimeType: 'image/jpeg', sizeBytes: 10 } };
const says = { message: vi.fn(), success: vi.fn(), error: vi.fn() };

function openList(parsed: unknown = {}, exitMs = 0) {
  const json = vi.fn(async () => {
    if (parsed instanceof Error) throw parsed;
    return parsed;
  });
  const openRecipe = vi.fn();
  const hook = renderHook(() => useRecipesPage({ groupId: 'g', currentUserId: 'me', isOnline: true, api: { json } as unknown as ApiClient, openRecipe, exitMs }));
  return { ...hook, openRecipe, json };
}
const chip = (page: ReturnType<typeof openList>['result']['current'], id: string) => page.chips.find((c) => c.id === id)!;

beforeEach(() => {
  vi.clearAllMocks();
  state.groceries = true;
  state.answered = true;
  state.writes = {};
  setAppToast(says);
  state.rows = {
    recipes: [recipe('Pasta', { cuisines: ['italian'] }), recipe('Cake', { method: 'baking' }), recipe('Idea', { to_try: true }), recipe('Draft', { draft: true })],
    ingredients: [line('flour', 'Cake'), line('eggs', 'Cake'), line('tomato', 'Pasta')],
    items: [item('flour', 'have'), item('eggs', 'have'), item('tomato', 'needed')],
  };
});

describe('the list', () => {
  it('counts what can be made, and each chip narrows the list', () => {
    const { result } = openList();
    expect(result.current.canMakeCount).toBe(1);
    expect(result.current.haveById.get('Cake')).toEqual({ have: 2, total: 2, canMake: true });
    act(() => chip(result.current, 'can-make').toggle());
    expect(result.current.filtered.map((r) => r.id)).toEqual(['Cake']);
    act(() => chip(result.current, 'can-make').toggle());
    act(() => chip(result.current, 'cuisine:italian').toggle());
    expect(result.current.filtered.map((r) => r.id)).toEqual(['Pasta']);
    expect(result.current.narrowed).toBe(true);
    act(() => chip(result.current, 'cuisine:italian').toggle());
    act(() => chip(result.current, 'to-try').toggle());
    expect(result.current.filtered.map((r) => r.id)).toEqual(['Idea']);
  });

  it('has no "Can make now" and reads no list while Groceries is off', () => {
    state.groceries = false;
    const { result } = openList();
    expect(chip(result.current, 'can-make')).toBeUndefined();
    expect(result.current.canMakeCount).toBe(0);
    expect(result.current.sheet.form.onToggleGroceryItemStatus).toBeUndefined();
  });
});

describe('the recipe sheet', () => {
  it('keeps its content while it slides away, and a sheet opened again meanwhile stays', () => {
    vi.useFakeTimers();
    const { result } = openList({}, 250);
    act(() => result.current.openReview(recipe('Cake')));
    act(() => result.current.sheet.close());
    expect(result.current.sheet).toMatchObject({ open: false, key: 'Cake' });
    act(() => result.current.openNew());
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.sheet).toMatchObject({ open: true, key: 'new' });
    vi.useRealTimers();
  });

  it('says where a scanned draft went once it is saved', () => {
    const { result, openRecipe } = openList();
    act(() => result.current.openReview(recipe('Draft', { draft: true })));
    act(() => result.current.sheet.form.onSave(recipe('Draft'), [], []));
    const [message, options] = says.success.mock.calls[0];
    expect(message).toBe('Saved Draft to Recipes');
    options.action.run();
    expect(openRecipe).toHaveBeenCalledWith('Draft');
  });
});

describe('a scan', () => {
  const page = {
    title: 'Soup',
    ingredients: [{ name: ' ', item: '' }, { name: '2 beaten eggs', item: 'egg' }, { name: 'dill', item: 'dill' }],
    steps: ['Boil'],
    structuredSteps: [{ text: 'Boil', ingredients: [2] }],
  };

  it('saves a draft with its photo, links safe names and opens the match step, then the review', async () => {
    const { result } = openList(page);
    await act(() => result.current.scan(async () => photo));
    const draft = state.writes.recipes.writeRow.mock.calls[0][0] as Recipe;
    const lines = state.writes.ingredients.writeRow.mock.calls.map(([l]) => l as RecipeIngredient);
    expect(draft).toMatchObject({ title: 'Soup', draft: true, source: 'page.jpg', source_type: 'photo' });
    expect(lines.map((l) => [l.name, l.item_name, l.position])).toEqual([['2 beaten eggs', 'eggs', 0], ['dill', 'dill', 1]]);
    // The step points at the third parsed line, which is the second row.
    expect(draft.steps?.[0].ingredientIds).toEqual([lines[1].id]);
    expect(state.link).toHaveBeenCalledWith(expect.objectContaining({ documentId: 'doc', entityType: 'recipe', entityId: draft.id }));
    expect(result.current.matchSheet?.open).toBe(true);
    act(() => result.current.matchSheet?.onDone());
    expect(result.current.matchSheet).toBeNull();
    expect(result.current.sheet).toMatchObject({ open: true, key: draft.id });
    expect(result.current.scanning).toBe(false);
  });

  it('makes nothing when the photo is refused or holds no recipe, says why and opens an empty form', async () => {
    const none = openList({ title: '', ingredients: [] });
    await act(() => none.result.current.scan(async () => photo));
    expect(says.error).toHaveBeenLastCalledWith(expect.stringMatching(/^Couldn't find a recipe/), undefined);
    expect(none.result.current.sheet).toMatchObject({ open: true, key: 'new' });
    const big = openList(page);
    await act(() => big.result.current.scan(async () => ({ ...photo, upload: { ...photo.upload, sizeBytes: 999 } })));
    expect(big.json).not.toHaveBeenCalled();
    expect(state.writes.recipes.writeRow).not.toHaveBeenCalled();
    expect(state.upload).not.toHaveBeenCalled();
  });

  it('stays quiet when the person backs out of the camera', async () => {
    const { result } = openList(page);
    await act(() => result.current.scan(async () => null));
    expect(result.current.sheet.open).toBe(false);
    expect(says.error).not.toHaveBeenCalled();
  });
});

describe("a recipe's page", () => {
  const openPage = () => {
    const onDeleted = vi.fn();
    return { ...renderHook(() => useRecipePage({ groupId: 'g', currentUserId: 'me', recipeId: 'Pasta', api: { fetch: vi.fn(), json: vi.fn() }, onDeleted, askTimerAlerts: vi.fn() })), onDeleted };
  };
  beforeEach(() => {
    state.rows.ingredients = [line('basil', 'Pasta', { position: 1 }), line('tomato', 'Pasta'), line('flour', 'Pasta', { position: 2 })];
  });

  it('waits for the server before it says a recipe is gone', () => {
    state.answered = false;
    expect(openPage().result.current.ready).toBe(true); // the saved copy has it
    state.rows.recipes = [];
    expect(openPage().result.current.ready).toBe(false);
    state.answered = true;
    expect(openPage().result.current.ready).toBe(true);
  });

  it('counts what you have, what is on the list and what is missing', () => {
    const { result } = openPage();
    expect(result.current.facts).toMatchObject({ kind: 'Italian', have: 1, total: 3, ready: false, missing: 1 });
    expect(result.current.ingredients.map((i) => i.id)).toEqual(['tomato', 'basil', 'flour']);
    expect(result.current.itemFor(result.current.ingredients[0])?.status).toBe('needed');
  });

  it('puts a missing ingredient on the list, and leaves one that is there alone', () => {
    const { result } = openPage();
    act(() => result.current.addToList(result.current.ingredients[0]));
    expect(state.writes.items.writeRow).not.toHaveBeenCalled();
    act(() => result.current.addToList(result.current.ingredients[1]));
    expect(state.writes.items.writeRow).toHaveBeenCalledWith(expect.objectContaining({ name: 'basil', status: 'needed', recipe_source_id: 'Pasta' }));
    expect(says.success).toHaveBeenCalledWith('Added basil to Groceries', undefined);
  });

  it('comes back to "Add missing" after a row opened from it, but not from the full edit', () => {
    const { result } = openPage();
    act(() => result.current.openMissing());
    act(() => result.current.missingSheet.onEdit(result.current.ingredients[1]));
    expect([result.current.missingSheet.open, result.current.lineSheet.open]).toEqual([false, true]);
    act(() => result.current.lineSheet.close());
    expect(result.current.missingSheet.open).toBe(true);
    act(() => result.current.missingSheet.onEdit(result.current.ingredients[1]));
    act(() => result.current.lineSheet.form.onEditFullRecipe());
    expect([result.current.missingSheet.open, result.current.lineSheet.open, result.current.editing]).toEqual([false, false, true]);
    expect(result.current.cuisineSuggestions).toEqual(['italian']);
  });
});
