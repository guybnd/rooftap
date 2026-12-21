// The Groceries helper's brief (its stores and sums for the "N to look at"
// count) used to load on the screen's first draw, and its answer redrew the
// whole page. It now loads only while the More menu is open (HOUP-966,
// components/helper-button.tsx HelperActionMenu).
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { renderScreen } from './render-screen';

const briefs = vi.hoisted(() => ({ helpers: [] as (string | null)[] }));

vi.mock('@homeup/core', async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>();
  return {
    ...real,
    useHelperBrief: (opts: { helper: string | null }) => {
      briefs.helpers.push(opts.helper);
      return null;
    },
  };
});

describe('Groceries helper in More', () => {
  it('reads no brief on the first draw, and shows the helper once More opens', async () => {
    const { default: Screen } = await import('../app/(tabs)/groceries/index');
    const r = await renderScreen(Screen, {
      tables: { grocery_items: [{ id: 'g1', name: 'Milk', status: 'needed', aisle: 'Dairy', sort_order: 0 }] } as never,
      modules: ['groceries', 'assistant'],
    });
    expect(briefs.helpers.filter((h) => h === 'groceries')).toHaveLength(0);
    fireEvent.click(screen.getAllByLabelText('More')[0]);
    await act(async () => {
      await new Promise((res) => setTimeout(res, 20));
    });
    expect(briefs.helpers).toContain('groceries');
    r.unmount();
  });
});
