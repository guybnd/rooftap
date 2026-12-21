// The recipe screen's have/need numbers, each ingredient's Have/Need chip and
// the "Add N missing" button now come from one memoised pass over the
// ingredients and one index of the grocery list (core have-status.ts), and
// the edit form's cuisine suggestions are read only when it opens. This pins
// what the screen shows, so that change stays invisible.
import { describe, expect, it, vi } from 'vitest';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { row } from './rows';

vi.mock('expo-router', async () => {
  const { stubModule: stub } = await import('./stub-module');
  return stub({
    useLocalSearchParams: () => ({ id: 'recipe-1' }),
    useGlobalSearchParams: () => ({}),
    usePathname: () => '/recipes/recipe-1',
    useSegments: () => [],
    useFocusEffect: () => {},
    useIsFocused: () => true,
    useRouter: () => ({ push: () => {}, back: () => {}, replace: () => {} }),
    useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {} }),
  });
});

describe('Recipe detail have/need', () => {
  it('shows the same counts, chips and missing button', async () => {
    const { default: Screen } = await import('../app/recipes/[id]');
    const ing = (id: string, name: string, position: number) =>
      row('recipe_ingredients', { id, recipe_id: 'recipe-1', name, item_name: null, position, quantity: null, unit: null });
    const r = await renderScreen(Screen, {
      modules: ['recipes', 'groceries'],
      tables: {
        recipes: [row('recipes', { id: 'recipe-1', title: 'Shakshuka', created_by: ME, cuisines: ['israeli'], method: 'cooking' })],
        recipe_ingredients: [ing('i1', 'Eggs', 0), ing('i2', 'Tomatoes', 1), ing('i3', 'Flour', 2)],
        grocery_items: [
          row('grocery_items', { id: 'g1', name: 'eggs', status: 'have', created_by: ME }),
          row('grocery_items', { id: 'g2', name: 'Tomatoes', status: 'needed', created_by: ME }),
        ],
      },
    });
    expect(r.errors).toEqual([]);
    const text = r.text();
    expect(text).toContain('Shakshuka');
    expect(text).toContain('1 of 3 have');
    expect(text).toContain('Have');
    expect(text).toContain('Need');
    expect(text).toContain('Add to list');
    // Tomatoes is already on the list, so only Flour is missing.
    expect(text).toContain('Add 1 missing to groceries');
    r.unmount();
  });
});
