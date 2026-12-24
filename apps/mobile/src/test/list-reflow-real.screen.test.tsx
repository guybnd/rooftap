// HOUP-1130: the gap of a row that leaves, on the real FlashList. It scrolls the page by itself to
// keep its first row in view when rows above it change, and it forgets a request not to after each
// commit. A scroll of its own under a slide makes every row jump first.
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react';
import { isLeaving } from '@homeup/core';
import type { FlashListRef } from '@shopify/flash-list';

vi.unmock('@shopify/flash-list');
const ROW = 72;
// jsdom lays nothing out: a cell is as tall as what it draws says, and the window is a phone's.
vi.mock('../../../../node_modules/@shopify/flash-list/dist/recyclerview/utils/measureLayout.js', async (original) => {
  const at = (width: number, height: number) => ({ x: 0, y: 0, width, height });
  return {
    ...(await original<object>()),
    areDimensionsEqual: (a: number, b: number) => a === b,
    areDimensionsNotEqual: (a: number, b: number) => a !== b,
    measureParentSize: () => at(360, 700),
    measureFirstChildLayout: () => at(360, 700),
    measureItemLayout: (cell: HTMLElement) => at(360, Number(cell.querySelector('[data-testid^="tall-"]')?.getAttribute('data-testid')?.slice(5) ?? 72)),
  };
});
vi.mock('react-native-reanimated', async () => (await import('./reanimated-stub')).reanimatedStub({ useReducedMotion: () => false }));

const { FlashList } = await import('@shopify/flash-list');
const { ReflowCell, ReflowProvider, useListReflow } = await import('@/components/list-reflow');

type Row = { id: string };
let page: ReturnType<typeof useListReflow<Row>>;
let list: React.RefObject<FlashListRef<Row> | null>;
function Page({ data }: { data: Row[] }) {
  list = React.useRef<FlashListRef<Row>>(null);
  page = useListReflow(list, data, { leaves: () => true, under: 32, page: null });
  return (
    <ReflowProvider value={page.cells}>
      <FlashList
        ref={list}
        testID="list"
        data={page.rows}
        keyExtractor={(row) => row.id}
        CellRendererComponent={ReflowCell}
        renderItem={({ item }) => <View testID={`tall-${isLeaving(item) ? 0 : ROW}`} />}
      />
    </ReflowProvider>
  );
}

const rows = (count: number, ...without: number[]): Row[] => Array.from({ length: count }, (_, i) => i).filter((i) => !without.includes(i)).map((i) => ({ id: `row ${i}` }));
const scroller = () => document.querySelector<HTMLElement>('[data-testid="list"]')!;
/** Where the page is, with what the list scrolled by itself. */
const at = () => scroller().scrollTop;
const scrollTo = (y: number) =>
  act(() => {
    Object.defineProperties(scroller(), { scrollTop: { value: y, writable: true, configurable: true }, scrollHeight: { value: 40 * ROW, configurable: true }, offsetHeight: { value: 700, configurable: true } });
    fireEvent.scroll(scroller());
    vi.advanceTimersByTime(300);
  });
const change = (view: ReturnType<typeof render>, data: Row[]) => {
  act(() => page.before());
  act(() => view.rerender(<Page data={data} />));
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('keeps the page where it is as rows just above the view close up, and as they come back', () => {
  const view = render(<Page data={rows(40)} />);
  scrollTo(3 * ROW);
  expect(list.current!.getAbsoluteLastScrollOffset()).toBe(3 * ROW);
  change(view, rows(40, 1, 2));
  expect(page.rows.filter((row) => isLeaving(row))).toHaveLength(2);
  expect(at()).toBe(3 * ROW);
  act(() => void vi.advanceTimersByTime(1000));
  expect(page.rows).toHaveLength(38);
  expect(at()).toBe(3 * ROW);
  change(view, rows(40));
  expect(at()).toBe(3 * ROW);
});

it('lets the list make up for rows that leave far above the view: what is in view stays', () => {
  const view = render(<Page data={rows(40)} />);
  scrollTo(17 * ROW);
  change(view, rows(40, 1, 2));
  act(() => void vi.advanceTimersByTime(1000));
  expect(at()).toBe(15 * ROW);
});
