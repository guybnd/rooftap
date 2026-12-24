// HOUP-1130: a long list closes the gap a row leaves instead of jumping.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook } from '@testing-library/react';
import type { FlashListRef } from '@shopify/flash-list';
import { isLeaving, LIST_REFLOW } from '@homeup/core';

const motion = vi.hoisted(() => ({ reduced: false }));
/** Hears what the cell inside it is drawn with. `view` is a new number for each new native view. */
const Probe = React.createContext<(cell: { top: number; slides: boolean; view: number; low: boolean }) => void>(() => {});
const count = { views: 0 };
/** What the screen says when each slide is over. */
const slides: (() => void)[] = [];
function CellView({ layout, style }: { layout?: (values: object) => { callback: () => void }; style: unknown }) {
  const say = React.useContext(Probe);
  const [view] = React.useState(() => ++count.views);
  const flat = Object.assign({}, ...[style].flat()) as { top: number; zIndex?: number };
  const stood = React.useRef({ top: flat.top, layout });
  React.useLayoutEffect(() => {
    if (stood.current.layout && stood.current.top !== flat.top) slides.push(stood.current.layout({}).callback);
    stood.current = { top: flat.top, layout };
  });
  React.useLayoutEffect(() => say({ top: flat.top, slides: !!layout, view, low: flat.zIndex === -1 }));
  return null;
}
vi.mock('react-native-reanimated', async () =>
  (await import('./reanimated-stub')).reanimatedStub({ useReducedMotion: () => motion.reduced, default: { View: (props: React.ComponentProps<typeof CellView>) => <CellView {...props} />, createAnimatedComponent: <T,>(c: T) => c } })
);

const { ReflowCell, ReflowProvider, useListReflow } = await import('@/components/list-reflow');

type Row = { id: string };
const rows = (...ids: string[]): Row[] => ids.map((id) => ({ id }));

const allOver = () => slides.splice(0).forEach((over) => over());

afterEach(() => {
  slides.length = 0;
  vi.useRealTimers();
  motion.reduced = false;
});

// The slide is Reanimated's layout transition. Android reads what a commit moves before React hands
// over the cell's `layout` prop, so the prop of one commit works from the next. FlashList keeps the
// heights by place and measures after it draws, so a change moves the cells in two commits.
describe('the cells of a list that changes', () => {
  type Drawn = { id: string; top: number; slides: boolean; view: number; low: boolean };
  const commits: Drawn[][] = [];
  const heightOf = (row: Row) => (isLeaving(row) ? 0 : 40 + 10 * (row.id.charCodeAt(0) % 5));
  let page: ReturnType<typeof useListReflow<Row>>;

  /** Places its rows as FlashList does. */
  function List({ data }: { data: Row[] }) {
    const [heights, setHeights] = React.useState(() => data.map(heightOf));
    const tall = data.map((row, i) => heights[i] ?? heightOf(row));
    React.useLayoutEffect(() => {
      const real = data.map(heightOf);
      if (real.join() !== heights.join()) setHeights(real);
    });
    const id = (i: number) => data[i].id;
    React.useLayoutEffect(() => {
      commits.push([...drawn.current.entries()].filter(([key]) => data.some((row) => row.id === key)).map(([key, cell]) => ({ id: key, ...cell })));
    });
    const drawn = React.useRef(new Map<string, Omit<Drawn, 'id'>>());
    return data.map((row, i) => (
      <Probe.Provider key={row.id} value={(cell) => void drawn.current.set(id(i), cell)}>
        <ReflowCell index={i} style={{ position: 'absolute', top: tall.slice(0, i).reduce((sum, h) => sum + h, 0) }} />
      </Probe.Provider>
    ));
  }
  function Page({ data }: { data: Row[] }) {
    const list = React.useRef({ getLayout: (i: number) => ({ height: heightOf(page.rows[i]) }), prepareForLayoutAnimationRender: () => {}, getFirstItemOffset: () => 0, getChildContainerDimensions: () => ({ height: 0 }), getWindowSize: () => ({ height: 700 }), getAbsoluteLastScrollOffset: () => 0 } as unknown as FlashListRef<Row>);
    page = useListReflow(list, data, { leaves: (row) => row.id !== 'label', under: 32, page: null });
    // Drawn again with every commit of the page, as the cells are for a new context.
    return <ReflowProvider value={page.cells}><List data={page.rows} /></ReflowProvider>;
  }

  /** Each move of a row that was there: did its cell slide, by the prop of the commit before? */
  const moves = () => {
    const seen: string[] = [];
    commits.forEach((cells, n) => {
      for (const cell of cells) {
        const was = commits[n - 1]?.find((c) => c.id === cell.id);
        if (was && was.view === cell.view && was.top !== cell.top) seen.push(`${cell.id} ${was.slides ? 'slides' : 'jumps'}${was.slides !== cell.slides ? ' as its slide goes on or off' : ''}`);
      }
    });
    return [...new Set(seen)];
  };
  const change = (from: Row[], to: Row[]) => {
    vi.useFakeTimers();
    commits.length = 0;
    const view = render(<Page data={from} />);
    act(() => page.before());
    view.rerender(<Page data={to} />);
    return view;
  };

  it('slides every row under one that leaves', () => {
    change(rows('a', 'b', 'c', 'd', 'e'), rows('a', 'c', 'd', 'e'));
    expect(moves().sort()).toEqual(['c slides', 'd slides', 'e slides']);
  });

  it('slides every row when a label goes with the file', () => {
    change(rows('label', 'x', 'label2', 'c', 'd'), rows('label2', 'c', 'd'));
    expect(moves().sort()).toEqual(['c slides', 'd slides', 'label2 slides', 'x slides']);
  });

  it('slides the rows that make room for one that comes back, over it', () => {
    change(rows('a', 'c', 'd'), rows('a', 'b', 'c', 'd'));
    expect(moves().sort()).toEqual(['c slides', 'd slides']);
    expect(commits.at(-1)!.filter((cell) => cell.low).map((cell) => cell.id)).toEqual(['b']);
  });

  it('puts the row that left away with no slide, and leaves no cell able to slide', () => {
    change(rows('a', 'b', 'c', 'd', 'e'), rows('a', 'c', 'd', 'e'));
    commits.splice(0, commits.length - 1);
    allOver();
    act(() => void vi.advanceTimersByTime(1000));
    expect(moves()).not.toEqual([]);
    // FlashList places the rows by the old heights first; both commits reach the screen as one.
    expect(moves().filter((move) => !move.endsWith('jumps'))).toEqual([]);
    expect(page.rows.map((row) => row.id)).toEqual(['a', 'c', 'd', 'e']);
    expect(commits.at(-1)!.some((cell) => cell.slides || cell.low)).toBe(false);
  });

  it('leaves no cell able to slide after a row came back', () => {
    change(rows('a', 'c'), rows('a', 'b', 'c'));
    allOver();
    act(() => void vi.advanceTimersByTime(1000));
    expect(commits.at(-1)!.some((cell) => cell.slides || cell.low)).toBe(false);
  });

  // A busy phone holds the screen up while the clock runs on (seen on the emulator, Dec 24): a slide that
  // lost its layout prop half way stood there, and the next row came to stand over it.
  it('keeps the slides on until the screen says that the last one is over', () => {
    change(rows('a', 'b', 'c', 'd'), rows('a', 'c', 'd'));
    const last = slides.pop()!;
    allOver();
    act(() => void vi.advanceTimersByTime(1500));
    expect(commits.at(-1)!.every((cell) => cell.slides)).toBe(true);
    expect(page.rows.some(isLeaving)).toBe(true);
    last();
    act(() => void vi.advanceTimersByTime(100));
    expect(commits.at(-1)!.some((cell) => cell.slides)).toBe(false);
    expect(page.rows.map((row) => row.id)).toEqual(['a', 'c', 'd']);
  });

  it('gives up on a slide that never says it is over', () => {
    change(rows('a', 'b', 'c'), rows('a', 'c'));
    act(() => void vi.advanceTimersByTime(3800));
    expect(commits.at(-1)!.some((cell) => cell.slides)).toBe(false);
  });

  it('leaves every other move alone, as for a search', () => {
    vi.useFakeTimers();
    commits.length = 0;
    const view = render(<Page data={rows('a', 'b', 'c')} />);
    view.rerender(<Page data={rows('b', 'c')} />);
    expect(moves().every((move) => move.endsWith('jumps'))).toBe(true);
  });
});

it('gives a cell that takes another row in the middle of a slide a fresh view', () => {
  const drawn: { slides: boolean; view: number }[] = [];
  const slide = () => ({ initialValues: {}, animations: {} });
  const Cell = ({ id, slides }: { id: string; slides: boolean }) => (
    <Probe.Provider value={(cell) => void drawn.push(cell)}>
      <ReflowProvider value={{ slide: slides ? slide : undefined, running: { value: 0 } as never, low: new Set(), gate: { ids: [id] }, hold: () => {} }}>
        <ReflowCell index={0} style={{ top: 0 }} />
      </ReflowProvider>
    </Probe.Provider>
  );
  const view = render(<Cell id="a" slides={false} />);
  view.rerender(<Cell id="b" slides={false} />);
  expect(drawn.at(-1)!.view).toBe(drawn[0].view);
  view.rerender(<Cell id="b" slides />);
  expect(drawn.at(-1)).toMatchObject({ slides: true, view: drawn[0].view });
  view.rerender(<Cell id="c" slides />);
  expect(drawn.at(-1)!.slides).toBe(false);
  expect(drawn.at(-1)!.view).not.toBe(drawn[0].view);
});

describe('useListReflow', () => {
  const scroll = { at: 0, to: null as number | null };
  const list = {
    current: {
      getLayout: () => ({ x: 0, y: 0, width: 300, height: 72 }),
      prepareForLayoutAnimationRender: vi.fn(),
      getFirstItemOffset: () => 100,
      getChildContainerDimensions: () => ({ width: 300, height: 900 }),
      getWindowSize: () => ({ width: 300, height: 700 }),
      getAbsoluteLastScrollOffset: () => scroll.at,
      scrollToOffset: ({ offset }: { offset: number }) => void (scroll.to = offset),
    } as unknown as FlashListRef<Row>,
  };
  /** The slide, the few frames it can start late, and the frames that look if it is over. */
  const DONE = LIST_REFLOW.ms + 60 + 100;
  const drawn = (shown: Row[]) => shown.map((row) => (isLeaving(row) ? `(${row.id} ${row.leaving.height})` : row.id)).join(' ');
  const draw = () => renderHook(({ data, under = 32, page = null }: { data: Row[]; under?: number; page?: string | null }) => useListReflow(list, data, { leaves: (row) => row.id !== 'label', under, page }), { initialProps: { data: rows('label', 'a', 'b') } as { data: Row[]; under?: number; page?: string | null } });

  it('keeps a row that left while the gap closes', () => {
    vi.useFakeTimers();
    const { result, rerender } = draw();
    act(() => result.current.before());
    rerender({ data: rows('label', 'b') });
    expect(drawn(result.current.rows)).toBe('label (a 72) b');
    act(() => void vi.advanceTimersByTime(DONE));
    expect(drawn(result.current.rows)).toBe('label b');
  });

  it('goes on when the server answers in the middle: the same files in a new list', () => {
    vi.useFakeTimers();
    const { result, rerender } = draw();
    act(() => result.current.before());
    rerender({ data: rows('label', 'b') });
    act(() => void vi.advanceTimersByTime(150));
    rerender({ data: rows('label', 'b') });
    expect(drawn(result.current.rows)).toBe('label (a 72) b');
    // And no longer than it had.
    act(() => void vi.advanceTimersByTime(DONE - 150));
    expect(drawn(result.current.rows)).toBe('label b');
  });

  it('starts clean on another page: a folder deleted with its files from inside it', () => {
    const { result, rerender } = draw();
    act(() => result.current.before());
    rerender({ data: rows('label', 'x'), page: 'top' });
    expect(drawn(result.current.rows)).toBe('label x');
    expect(result.current.foot).toBe(0);
  });

  it('lets the row go when other files come: a search', () => {
    vi.useFakeTimers();
    const { result, rerender } = draw();
    act(() => result.current.before());
    rerender({ data: rows('label', 'b') });
    act(() => void vi.advanceTimersByTime(150));
    rerender({ data: rows('label', 'x', 'y') });
    expect(drawn(result.current.rows)).toBe('label x y');
  });

  it('keeps the room of a row that left at the end of a page, then eases the page down', () => {
    vi.useFakeTimers();
    scroll.at = 372;
    const { result, rerender } = draw();
    act(() => result.current.before());
    rerender({ data: rows('label', 'b') });
    expect(result.current.foot).toBe(72);
    act(() => void vi.advanceTimersByTime(DONE));
    expect(scroll.to).toBe(332);
    // The server's answer comes while the page eases down.
    rerender({ data: rows('label', 'b') });
    expect(result.current.foot).toBe(72);
    act(() => void vi.advanceTimersByTime(400));
    expect(result.current.foot).toBe(0);
  });

  it('keeps the room of all that goes: the last file, its label, and the bar of the select mode', () => {
    const all = rows('label', 'a', 'b');
    const { result, rerender } = draw();
    rerender({ data: all });
    rerender({ data: all, under: 96 });
    act(() => result.current.before());
    rerender({ data: rows('b'), under: 32 });
    expect(drawn(result.current.rows)).toBe('(a 72) b');
    expect(result.current.foot).toBe(72 + 72 + 64);
  });

  it('keeps nothing with reduced motion', () => {
    motion.reduced = true;
    const { result, rerender } = draw();
    act(() => result.current.before());
    rerender({ data: rows('label', 'b') });
    expect(drawn(result.current.rows)).toBe('label b');
  });

  it('keeps nothing when the page did not say so, as for a search', () => {
    const { result, rerender } = draw();
    rerender({ data: rows('label', 'b') });
    expect(drawn(result.current.rows)).toBe('label b');
  });
});
