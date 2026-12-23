// The groceries search results card (search-results.tsx, pick page option A):
// rows you already have come first with Need it, then Add "<query>", then
// library entries, all in one card; each button calls its own action.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ThemeProvider } from '@homeup/ui';
import { grocerySearchResults, type GroceryItem, type LibraryOverride, type ThemeId } from '@homeup/core';
import { GroceriesSearchResults } from '@/features/groceries/search-results';

afterEach(cleanup);

const row = (id: string, name: string, status: GroceryItem['status'], price_cents: number | null = null) =>
  ({ id, name, status, aisle: 'meat_seafood', price_cents }) as GroceryItem;
const lib: LibraryOverride = { item_name: 'Chickpeas', aisle: 'pantry', typical_price_cents: 180, shelf_life_days: null };

describe('grocery search results card', () => {
  it.each<ThemeId>(['pop-night', 'pop-day', 'graphite'])('shows what you have, the add and the library in order (%s)', (themeId) => {
    const items = [row('b', 'Chicken breast', 'have', 1600), row('w', 'Whole chicken', 'have', 1000), row('m', 'Milk', 'have')];
    const results = grocerySearchResults(items, [lib], 'chick');
    const onNeedAgain = vi.fn();
    const onAddLibrary = vi.fn();
    const onAddPlain = vi.fn();
    const view = render(
      <ThemeProvider themeId={themeId}>
        <GroceriesSearchResults
          results={results}
          query="chick"
          priceFor={() => null}
          onNeedAgain={onNeedAgain}
          onAddLibrary={onAddLibrary}
          onAddPlain={onAddPlain}
        />
      </ThemeProvider>,
    );
    const text = view.container.textContent ?? '';
    expect(text.indexOf('Already in your cupboard')).toBeLessThan(text.indexOf('Chicken breast'));
    expect(text.indexOf('Whole chicken')).toBeLessThan(text.indexOf('Add "chick"'));
    expect(text.indexOf('Add "chick"')).toBeLessThan(text.indexOf('From your library'));
    expect(text).toContain('Meat & Seafood · ~$16');
    expect(text).not.toContain('Milk');

    fireEvent.click(view.getByLabelText('Need Chicken breast again'));
    expect(onNeedAgain).toHaveBeenCalledWith(items[0]);
    fireEvent.click(view.getByLabelText('Add chick to the list'));
    expect(onAddPlain).toHaveBeenCalledWith('chick', results.addAisle);
    fireEvent.click(view.getByLabelText('Add Chickpeas from your library'));
    expect(onAddLibrary).toHaveBeenCalledWith(lib);
  });

  it('a row that is needed says it is on the list, with no button', () => {
    const results = grocerySearchResults([row('b', 'Chicken breast', 'needed')], [], 'chick');
    const view = render(
      <ThemeProvider themeId="pop-night">
        <GroceriesSearchResults results={results} query="chick" priceFor={() => null} onNeedAgain={() => {}} onAddLibrary={() => {}} onAddPlain={() => {}} />
      </ThemeProvider>,
    );
    expect(view.getByText('Already on your list')).toBeTruthy();
    expect(view.getByLabelText('Chicken breast is on the list')).toBeTruthy();
    expect(view.queryByLabelText('Need Chicken breast again')).toBeNull();
  });
});

// HOUP-939: while the card answers the query, the list under it keeps every
// row. Filtering it on each key mounted and unmounted dozens of rows and their
// row animations, which froze the phone on the emulator.
describe('groceries tab while the search card shows', () => {
  it('keeps the whole list under the card after the search debounce', async () => {
    const { renderScreen } = await import('./render-screen');
    const { row: dbRow } = await import('./rows');
    const { default: Screen } = await import('../app/(tabs)/groceries/index');
    const r = await renderScreen(Screen, {
      tables: {
        grocery_items: [
          dbRow('grocery_items', { name: 'Oat milk', status: 'have', aisle: 'Dairy' }),
          dbRow('grocery_items', { name: 'Bread rolls', status: 'needed', aisle: 'Bakery' }),
        ],
      },
      modules: ['groceries'],
    });
    expect(r.text()).toContain('Bread rolls');
    const box = r.container.querySelector('input[placeholder^="Search or add"]') as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'milk' } });
    // Past the list search's 300 ms debounce.
    await act(async () => {
      await new Promise((done) => setTimeout(done, 400));
    });
    const text = r.text();
    expect(text).toContain('Already in your cupboard');
    expect(text).toContain('Bread rolls');
    // The page head (count, buttons, Add) dims with the list at rest (mock A), and comes back once the search clears.
    expect(headOpacity(r.container)).toBe('0.32');
    fireEvent.change(box, { target: { value: '' } });
    await act(async () => {
      await new Promise((done) => setTimeout(done, 400));
    });
    expect(headOpacity(r.container)).toBeNull();
    r.unmount();
  });

  // An aisle-name prefix ("pan" for Pantry) is a normal word while typing: the
  // card stays with its Add row, and the list doesn't filter to that aisle.
  it('keeps the card for a word that starts like an aisle name', async () => {
    const { renderScreen } = await import('./render-screen');
    const { row: dbRow } = await import('./rows');
    const { default: Screen } = await import('../app/(tabs)/groceries/index');
    const r = await renderScreen(Screen, {
      tables: {
        grocery_items: [
          dbRow('grocery_items', { name: 'Oat milk', status: 'have', aisle: 'dairy_eggs' }),
          dbRow('grocery_items', { name: 'Bread rolls', status: 'needed', aisle: 'bakery' }),
        ],
      },
      modules: ['groceries'],
    });
    const box = r.container.querySelector('input[placeholder^="Search or add"]') as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'pan' } });
    await act(async () => {
      await new Promise((done) => setTimeout(done, 400));
    });
    const text = r.text();
    expect(text).toContain('Add "pan"');
    expect(text).toContain('Bread rolls');
    r.unmount();
  });
});

/** The opacity set on the "to buy" lede or any box around it, if one is set below 1. */
function headOpacity(root: HTMLElement): string | null {
  const label = [...root.querySelectorAll('*')].find((el) => el.textContent === 'to buy') as HTMLElement | undefined;
  for (let el: HTMLElement | null = label ?? null; el; el = el.parentElement) {
    const o = el.style?.opacity;
    if (o && o !== '1') return o;
  }
  return null;
}
