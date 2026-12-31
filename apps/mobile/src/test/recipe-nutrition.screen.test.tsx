// The "Per serving" card on a recipe (HOUP-1227): its chips, and the sheet
// that a tap opens with the four numbers in it.
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { row } from './rows';
import { settle } from './tab-pages';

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

const open = async (nutrition: unknown) => {
  const { default: Screen } = await import('../app/recipes/[id]');
  return renderScreen(Screen, {
    modules: ['recipes'],
    tables: {
      recipes: [row('recipes', { id: 'recipe-1', title: 'Steak and potatoes', servings: 2, created_by: ME, cuisines: [], nutrition })],
      recipe_ingredients: [row('recipe_ingredients', { id: 'i1', recipe_id: 'recipe-1', name: '2 steaks', item_name: null, position: 0, quantity: null, unit: null })],
    },
  });
};

describe('Calories and protein on a recipe', () => {
  it('shows the numbers for one serving and opens them on a tap', async () => {
    const r = await open({ kcal: 640, protein_g: 46, carbs_g: 52, fat_g: 28, from: 'estimate' });
    for (const text of ['Per serving', 'Estimate', '640 kcal', '46 g protein', '52 g carbs', '28 g fat']) expect(r.text()).toContain(text);
    expect(r.text()).not.toContain('Add calories and protein');
    fireEvent.click(screen.getByRole('button', { name: /^Per serving/ }));
    await settle();
    expect((screen.getByLabelText('Energy, in kcal') as HTMLInputElement).value).toBe('640');
    expect(screen.getByText('Estimate from the ingredients')).toBeTruthy();
    expect(r.errors).toEqual([]);
  });

  it('offers the way to them on a recipe with none', async () => {
    const r = await open(null);
    expect(r.text()).not.toContain('Per serving');
    fireEvent.click(screen.getByText('Add calories and protein'));
    await settle();
    expect((screen.getByLabelText('Protein, in g') as HTMLInputElement).value).toBe('');
  });
});
