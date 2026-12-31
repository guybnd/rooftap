// "Finished cooking" (HOUP-1228): the Finish button in cook mode opens the
// sheet, and Done sends one serving to the phone's health store. Stop asks nothing.
import { cleanup, fireEvent, screen } from '@testing-library/react';
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { row } from './rows';
import { settle } from './tab-pages';

const phoneHealth = vi.hoisted(() => ({ name: 'Health Connect', status: vi.fn(async () => 'ready'), askMeals: vi.fn(async () => true), addMeal: vi.fn(async () => {}) }));
vi.mock('@/lib/device/phone-health', () => ({ phoneHealth }));
vi.mock('expo-router', async () => {
  const { stubModule: stub } = await import('./stub-module');
  return stub({
    useLocalSearchParams: () => ({ id: 'recipe-1' }),
    useGlobalSearchParams: () => ({}),
    usePathname: () => '/recipes/cook/recipe-1',
    useSegments: () => [],
    useFocusEffect: () => {},
    useIsFocused: () => true,
    useRouter: () => ({ push: () => {}, back: () => {}, replace: () => {}, canGoBack: () => true }),
    useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {} }),
  });
});

const cook = async () => {
  const { default: Cook } = await import('../app/recipes/cook/[id]');
  const { CookedMealSheet } = await import('../features/cook/cooked-meal-sheet');
  const Both = () => (
    <>
      <Cook />
      <CookedMealSheet />
    </>
  );
  const r = await renderScreen(Both, {
    modules: ['recipes', 'health'],
    tables: {
      recipes: [row('recipes', { id: 'recipe-1', title: 'Steak and potatoes', servings: 2, created_by: ME, cuisines: [], instructions: 'Cook it.', steps: [{ text: 'Cook it.' }], nutrition: { kcal: 640, protein_g: 46, carbs_g: 52, fat_g: 28, from: 'estimate' } })],
    },
  });
  await settle();
  return r;
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('a meal that is ready', () => {
  it('offers the serving, and adds it with Done', async () => {
    await cook();
    fireEvent.click(screen.getByText('Finish cooking'));
    await settle();
    const page = document.body.textContent ?? '';
    for (const text of ['Finished cooking', 'Steak and potatoes, about 640 kcal', 'Add my serving to Health Connect']) expect(page).toContain(text);
    fireEvent.click(screen.getByText('Done'));
    await settle();
    expect(phoneHealth.addMeal).toHaveBeenCalledWith(expect.objectContaining({ name: 'Steak and potatoes', kcal: 640, protein_g: 46 }));
  });

  it('asks nothing when the cook is stopped', async () => {
    await cook();
    fireEvent.click(screen.getByText('Stop'));
    await settle();
    expect(document.body.textContent).not.toContain('Finished cooking');
  });
});
