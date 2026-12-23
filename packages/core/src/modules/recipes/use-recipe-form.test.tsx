// @vitest-environment jsdom
// The recipe sheet's logic, once for both apps.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroceryItem, Recipe, RecipeIngredient } from '../../types';
import { useRecipeForm } from './use-recipe-form';

vi.mock('../../modules-store', () => ({ useModules: () => ({ server: () => true, feature: () => true }) }));

// The store's copy of a row, when it changed after the sheet opened.
const store = vi.hoisted(() => ({ now: {} as Record<string, object> }));
vi.mock('../../data/edited-row', async (real) => ({ ...(await real<object>()), liveRow: (_: unknown, row: { id: string }) => store.now[row.id] ?? row }));
beforeEach(() => void (store.now = {}));

const milk = { id: 'i1', name: 'Milk', aisle: 'dairy', status: 'have', deleted: false } as unknown as GroceryItem;
const draft = { id: 'r1', group_id: 'g1', title: 'Pancakes', draft: true } as unknown as Recipe;
const line = (id: string, name: string, position: number) =>
  ({ id, recipe_id: 'r1', group_id: 'g1', name, item_name: null, quantity: 1, unit: null, position, deleted: false }) as unknown as RecipeIngredient;

function open(input: Partial<Parameters<typeof useRecipeForm>[0]> = {}) {
  const spies = { onSave: vi.fn(), onClose: vi.fn(), onRemember: vi.fn(), onPatchIngredient: vi.fn(), onRemoveIngredientRow: vi.fn(), onDiscard: vi.fn(), onCreateGroceryItemForIngredient: vi.fn() };
  const hook = renderHook(() => useRecipeForm({ open: true, groupId: 'g1', groceryItems: [milk], allIngredients: [], ...spies, ...input }));
  return { ...hook, ...spies };
}

describe('useRecipeForm', () => {
  it('saves the filled rows in order, and never shows an empty list', () => {
    const { result, onSave, onClose } = open();
    act(() => result.current.removeRow(result.current.rows[0].key));
    expect(result.current.rows).toHaveLength(1);
    act(() => result.current.set({ title: ' Toast ' }));
    act(() => result.current.setRow(result.current.rows[0].key, { name: 'Bread' }));
    act(() => result.current.addRow());
    act(() => result.current.submit());
    expect(onSave.mock.calls[0][0]).toMatchObject({ title: 'Toast' });
    expect(onSave.mock.calls[0][1]).toMatchObject([{ name: 'Bread', position: 0 }]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('moves a step, and stops at the ends', () => {
    const { result } = open();
    act(() => result.current.setStep(result.current.form.steps[0].key, { text: 'Mix' }));
    act(() => result.current.addStep());
    act(() => result.current.setStep(result.current.form.steps[1].key, { text: 'Bake' }));
    act(() => result.current.moveStep(result.current.form.steps[1].key, 1));
    expect(result.current.form.steps.map((s) => s.text)).toEqual(['Mix', 'Bake']);
    act(() => result.current.moveStep(result.current.form.steps[1].key, -1));
    expect(result.current.form.steps.map((s) => s.text)).toEqual(['Bake', 'Mix']);
  });

  it('a match someone accepts is written to the store and stays in the saved row', () => {
    const { result, onPatchIngredient, onRemember, onSave } = open({ recipe: draft, ingredients: [line('n1', 'full cream milk', 0)] });
    expect(result.current.suggestionCount).toBe(1);
    act(() => result.current.acceptMatch('n1', 'Milk'));
    expect(onPatchIngredient).toHaveBeenCalledWith('n1', { item_name: 'Milk' });
    expect(onRemember).toHaveBeenCalledWith(expect.any(String), 'Milk');
    act(() => result.current.submit());
    expect(onSave.mock.calls[0]).toMatchObject([{ id: 'r1', draft: false }, [{ id: 'n1', item_name: 'Milk' }], []]);
  });

  it('a match someone rejects is a new item', () => {
    const { result, onRemember } = open({ recipe: draft, ingredients: [line('n1', 'full cream milk', 0)] });
    act(() => result.current.rejectMatch('n1'));
    expect([result.current.suggestionCount, result.current.rows[0].review]).toEqual([0, { kind: 'new' }]);
    const [alias, itemName] = onRemember.mock.calls[0];
    expect(alias).toBe(itemName);
  });

  it('an ingredient removed in the quick editor does not come back on save', () => {
    const { result, onRemoveIngredientRow, onSave } = open({ recipe: draft, ingredients: [line('n1', 'Flour', 0), line('n2', 'Eggs', 1)] });
    act(() => result.current.editor.show('n1'));
    expect(result.current.editor.ingredient?.id).toBe('n1');
    act(() => result.current.editor.remove('n1'));
    act(() => result.current.submit());
    expect(onRemoveIngredientRow).toHaveBeenCalledWith('n1');
    expect(onSave.mock.calls[0][1]).toMatchObject([{ id: 'n2', position: 0 }]);
  });

  // GROC-5: while the sheet was open, someone else added Salt, took Eggs out and changed the servings.
  describe('while someone else changes the recipe', () => {
    const recipe = { id: 'r1', group_id: 'g1', title: 'Pancakes', servings: 2 } as unknown as Recipe;
    const flour = line('n1', 'Flour', 0);
    const change = (edit: (form: ReturnType<typeof useRecipeForm>) => void) => {
      const onSave = vi.fn();
      const hook = renderHook((p: { ingredients: RecipeIngredient[] }) => useRecipeForm({ open: true, recipe, groupId: 'g1', groceryItems: [], allIngredients: [], onSave, onClose: vi.fn(), ...p }), {
        initialProps: { ingredients: [flour, line('n2', 'Eggs', 1), line('n3', 'Milk', 2)] },
      });
      act(() => edit(hook.result.current));
      store.now.r1 = { ...recipe, servings: 6 };
      hook.rerender({ ingredients: [{ ...flour, quantity: 500 }, line('n3', 'Milk', 2), line('n4', 'Salt', 3)] });
      act(() => hook.result.current.submit());
      const [saved, lines, removed] = onSave.mock.calls[0] as [Recipe, RecipeIngredient[], string[]];
      return { saved, lines, removed };
    };

    it('keeps what they changed, and does not delete what they added', () => {
      const { saved, lines, removed } = change((f) => f.set({ title: 'Best pancakes' }));
      expect(saved).toMatchObject({ title: 'Best pancakes', servings: 6 });
      expect(lines).toMatchObject([{ id: 'n1', quantity: 500 }, { id: 'n3' }]);
      expect(removed).toEqual([]);
    });

    it('removes only the ingredient taken out here', () => {
      const { lines, removed } = change((f) => f.removeRow(f.rows[2].key));
      expect(lines.map((l) => l.id)).toEqual(['n1']);
      expect(removed).toEqual(['n3']);
    });

    it('an ingredient they took out comes back, as a new line, only when it was changed here', () => {
      const { lines } = change((f) => f.setRow(f.rows[1].key, { quantity: 4 }));
      expect(lines.map((l) => l.name)).toEqual(['Flour', 'Eggs', 'Milk']);
      expect(lines[1].id).not.toBe('n2');
    });
  });
});
