// Settings > About > Memory: the panel reads the app's JS heap, the stored
// tables (biggest first) and the open pages, and keeps the heap from the last
// time the app went to the background (core memory-reading.ts, lib/memory-reading.ts).
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

vi.mock('../lib/legend/environment', () => ({
  localStoredSizes: async () => [
    { key: 'household_tasks__g1', bytes: 2 * 1024 * 1024 },
    { key: 'household_tasks__g1__m', bytes: 1024 },
    { key: 'grocery_items__g1', bytes: 300 * 1024 },
  ],
}));

const listeners: ((s: string) => void)[] = [];
const rn = await import('react-native');
vi.spyOn(rn.AppState, 'addEventListener').mockImplementation(((_: string, l: (s: string) => void) => {
  listeners.push(l);
  return { remove: () => {} };
}) as typeof rn.AppState.addEventListener);

(globalThis as { HermesInternal?: unknown }).HermesInternal = {
  getInstrumentedStats: () => ({ js_heapSize: 48 * 1024 * 1024, js_allocatedBytes: 30 * 1024 * 1024, js_mallocSizeEstimate: 2 * 1024 * 1024, js_numGCs: 7 }),
};

const { MemorySettings } = await import('../features/settings/panels/memory-settings');

afterEach(cleanup);

describe('memory reading', () => {
  it('shows the app heap and the stored tables, biggest first', async () => {
    const view = render(<MemorySettings />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(view.queryByText('48 MB')).not.toBeNull();
    expect(view.queryByText(/^30 MB in use, 2 MB outside the heap, 7 clean-ups/)).not.toBeNull();
    const names = view.getAllByText(/^(household_tasks|grocery_items)$/).map((n) => n.textContent);
    expect(names).toEqual(['household_tasks', 'grocery_items']);
    expect(view.queryByText('2 MB')).not.toBeNull();
    expect(view.queryByText('Leave the app and come back to see it.')).not.toBeNull();
  });

  it('keeps the heap from the last trip to the background', async () => {
    const view = render(<MemorySettings />);
    expect(listeners.length).toBeGreaterThan(0);
    act(() => listeners.forEach((l) => l('background')));
    expect(view.queryByText(/^App 48 MB/)).not.toBeNull();
  });
});
