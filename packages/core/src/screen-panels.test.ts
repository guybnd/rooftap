import { describe, expect, it } from 'vitest';
import { arrangePanels, movePanel, panelRows, readScreenPanels, togglePanel, type ScreenPanel } from './screen-panels';

const PANELS: ScreenPanel[] = [
  { id: 'kpis', label: 'Numbers' },
  { id: 'timeline', label: 'Timeline', width: 'half' },
  { id: 'outgoings', label: 'Outgoings', width: 'half' },
  { id: 'map', label: 'Cover map', width: 'half' },
  { id: 'spend', label: 'Where it goes', width: 'half' },
  { id: 'policies', label: 'Policies', keep: true },
];

describe('screen panels', () => {
  it('starts with every panel on, in the default order', () => {
    const a = arrangePanels(PANELS, undefined);
    expect(a.map((p) => p.id)).toEqual(PANELS.map((p) => p.id));
    expect(a.every((p) => p.shown)).toBe(true);
  });

  it('keeps the stored order and puts a new panel after its default neighbour', () => {
    const a = arrangePanels(PANELS, { order: ['policies', 'kpis', 'map', 'gone'] });
    expect(a.map((p) => p.id)).toEqual(['policies', 'kpis', 'timeline', 'outgoings', 'map', 'spend']);
  });

  it('turns a panel off and back on', () => {
    const off = togglePanel(PANELS, undefined, 'map');
    expect(arrangePanels(PANELS, off).find((p) => p.id === 'map')?.shown).toBe(false);
    const on = togglePanel(PANELS, off, 'map');
    expect(arrangePanels(PANELS, on).every((p) => p.shown)).toBe(true);
  });

  it('never hides a kept panel', () => {
    const p = togglePanel(PANELS, undefined, 'policies');
    expect(arrangePanels(PANELS, p).find((x) => x.id === 'policies')?.shown).toBe(true);
    expect(arrangePanels(PANELS, { hidden: ['policies'] }).find((x) => x.id === 'policies')?.shown).toBe(true);
  });

  it('moves a panel and stops at the ends', () => {
    expect(movePanel(PANELS, undefined, 'policies', -1).order?.slice(-2)).toEqual(['policies', 'spend']);
    expect(movePanel(PANELS, undefined, 'kpis', -1).order?.[0]).toBe('kpis');
  });

  it('pairs half panels into rows and skips hidden ones', () => {
    const rows = panelRows(arrangePanels(PANELS, { hidden: ['outgoings'] }));
    expect(rows.map((r) => r.map((p) => p.id))).toEqual([['kpis'], ['timeline', 'map'], ['spend'], ['policies']]);
  });

  it('reads junk as no choice', () => {
    expect(readScreenPanels(null)).toEqual({});
    expect(readScreenPanels([1])).toEqual({});
    expect(readScreenPanels({ insurance: { order: ['a', 2], hidden: 'x' } })).toEqual({ insurance: { order: ['a'], hidden: undefined } });
  });
});
