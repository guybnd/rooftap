// Costs draws its page once when it opens (HOUP-967). Guy's phone took 563 ms
// to show Costs and 1.1 s to settle: right after the page drew, the comment
// counts for its lines landed and the Money helper's brief loaded, and each
// answer redrew the whole page (hero, chart, cards, every category). Both now
// load where they show: the comment counts in RowCommentsProvider (only lines
// with a comment redraw), the helper's brief in its More row (only while More
// is open). The glance card stands for the page: it has no memo, so any redraw
// of the page redraws it.
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderScreen } from './render-screen';

const draws = vi.hoisted(() => ({ glance: 0 }));

vi.mock('@/features/costs/costs-glance', async (original) => {
  const m = (await original()) as typeof import('@/features/costs/costs-glance');
  const React = await import('react');
  function CountedGlance(props: React.ComponentProps<typeof m.CostsGlanceCard>) {
    draws.glance++;
    return React.createElement(m.CostsGlanceCard, props);
  }
  return { ...m, CostsGlanceCard: CountedGlance };
});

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

describe('Costs when it opens', () => {
  it('draws the page once, with the Assistant and money insights on', async () => {
    const { default: Screen } = await import('../app/(tabs)/costs/index');
    const modules = ['costs', 'money-insights', 'assistant'];
    // The bank was read earlier in the session (Home reads it at launch), so
    // Costs opens on the full page at once, as it does on the phone.
    (await renderScreen(Screen, { tables: { cost_items: LINES }, modules })).unmount();
    draws.glance = 0;
    const r = await renderScreen(Screen, { tables: { cost_items: LINES }, modules });
    expect(r.text()).toContain('Utilities');
    expect(draws.glance).toBe(1);
    r.unmount();
  });
});
