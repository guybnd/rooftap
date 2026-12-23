// The folded categories of the Costs chart ("Everything else") are a bright
// block, so they stay white at night. A night panel colour there is dark
// violet on a dark violet card, and the bars and the legend key disappear.
import * as React from 'react';
import { expect, it } from 'vitest';
import { ThemeProvider } from '@homeup/ui';
import { renderScreen } from './render-screen';

const CATEGORIES = ['rent', 'utilities', 'internet', 'insurance', 'subscription', 'transport'];
const LINES = CATEGORIES.map((category, i) => ({
  id: `line-${i}`,
  name: `Line ${i}`,
  amount: 5000 + i * 1000,
  cadence: 'monthly',
  category,
  created_by: 'me',
  start_date: '2026-01-01',
  price_changes: [],
  sort_order: i,
}));

it.each(['pop-day', 'pop-night'] as const)('draws the folded categories white under %s', async (themeId) => {
  const { default: Costs } = await import('../app/(tabs)/costs/index');
  const Screen = () => (
    <ThemeProvider themeId={themeId}>
      <Costs />
    </ThemeProvider>
  );
  const r = await renderScreen(Screen, { tables: { cost_items: LINES }, modules: ['costs'] });
  const label = r.getByText('Everything else');
  const key = label.parentElement!.querySelector<HTMLElement>('div[style*="background-color"]')!;
  expect(key.style.backgroundColor).toBe('rgb(255, 255, 255)');
  // The bar under the total: two named categories, the rest white, a near-black line between them.
  const parts = r.getAllByLabelText(/Show it on the chart$/);
  expect(parts.filter((el) => el.style.backgroundColor === 'rgb(255, 255, 255)').length).toBe(parts.length - 2);
  expect(new Set(parts.map((el) => el.style.borderRightColor))).toEqual(new Set(['rgb(22, 22, 22)']));
  r.unmount();
});
