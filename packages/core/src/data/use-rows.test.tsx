// @vitest-environment jsdom
import { observable } from '@legendapp/state';
import { synced } from '@legendapp/state/sync';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { copiedRows, readableRows, stableRows, useRows } from './use-rows';
import { useSlotRows } from '../slots/rows';
import type { GroupStore } from './create-group-store';

interface Row {
  id: string;
  group_id: string;
  deleted: boolean;
  name?: string | null;
  tags?: string[];
}

const row = (id: string, extra: Partial<Row> = {}): Row => ({ id, group_id: 'g', deleted: false, name: id, ...extra });

describe('readableRows', () => {
  it('skips tombstones, partial rows, deleted rows and rows missing a required field', () => {
    const record = {
      a: row('a'),
      b: Symbol('delete') as unknown as Row,
      c: { group_id: 'g', deleted: false } as unknown as Row,
      d: row('d', { deleted: true }),
      e: row('e', { name: null }),
      f: undefined,
    };
    expect(readableRows(record).map((r) => r.id)).toEqual(['a', 'e']);
    expect(readableRows(record, ['name']).map((r) => r.id)).toEqual(['a']);
    expect(readableRows(record, [], true).map((r) => r.id)).toEqual(['a', 'd', 'e']);
    expect(readableRows(null)).toEqual([]);
  });
});

describe('stableRows', () => {
  it('keeps the old array when nothing changed, and old objects for unchanged rows', () => {
    const prev = [row('a'), row('b', { tags: ['x'] })];
    const same = stableRows(prev, [row('a'), row('b', { tags: ['x'] })]);
    expect(same).toBe(prev);

    const changed = stableRows(prev, [row('a'), row('b', { tags: ['y'] })]);
    expect(changed).not.toBe(prev);
    expect(changed[0]).toBe(prev[0]);
    expect(changed[1]).not.toBe(prev[1]);

    const reordered = stableRows(prev, [row('b', { tags: ['x'] }), row('a')]);
    expect(reordered).not.toBe(prev);
    expect(reordered[0]).toBe(prev[1]);
  });
});

describe('useRows', () => {
  it('returns the same array across renders until a row changes, and sees in-place edits', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a', { tags: ['x'] }), b: row('b') });
    const { result, rerender } = renderHook(() => useRows(store$));
    const first = result.current;
    expect(first.map((r) => r.id)).toEqual(['a', 'b']);

    rerender();
    expect(result.current).toBe(first);

    // A nested edit Legend makes in place on the same array (#644's case).
    act(() => {
      store$.a.tags[0].set('y');
    });
    expect(result.current).not.toBe(first);
    expect(result.current[0].tags).toEqual(['y']);
    expect(result.current[1]).toBe(first[1]);

    act(() => {
      store$.b.deleted.set(true);
    });
    expect(result.current.map((r) => r.id)).toEqual(['a']);
  });

  it('hands a memoised row a new object when a field changes in place (HOUP-880)', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a'), b: row('b') });
    const raw = store$.peek().a;
    const { result } = renderHook(() => useRows(store$));
    const first = result.current;

    act(() => {
      store$.a.name.set('moved');
    });
    // Legend kept the same raw object; a row memoised on it would skip its redraw.
    expect(store$.peek().a).toBe(raw);
    expect(result.current[0]).not.toBe(first[0]);
    expect(result.current[0].name).toBe('moved');
    expect(result.current[1]).toBe(first[1]);
  });

  it('applies the where filter', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a'), b: row('b') });
    const { result } = renderHook(() => useRows(store$, (r) => r.id === 'b'));
    expect(result.current.map((r) => r.id)).toEqual(['b']);
  });
});

describe('shared row copies', () => {
  it('copies a row once for every reader, and again only after it changes', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a', { tags: ['x'] }), b: row('b') });
    const one = renderHook(() => useRows(store$));
    const two = renderHook(() => useRows(store$, (r) => r.id === 'a'));
    // Two readers get the same copy of row a.
    expect(two.result.current[0]).toBe(one.result.current[0]);

    const before = copiedRows(store$, [], false);
    expect(copiedRows(store$, [], false)[1]).toBe(before[1]);

    act(() => {
      store$.a.tags[0].set('y');
    });
    const after = copiedRows(store$, [], false);
    expect(after[0]).not.toBe(before[0]);
    expect(after[0].tags).toEqual(['y']);
    expect(after[1]).toBe(before[1]);
    expect(one.result.current[0]).toBe(after[0]);
    expect(two.result.current[0]).toBe(after[0]);
  });

  it('starts over when the whole record is replaced', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a') });
    const before = copiedRows(store$, [], false);
    act(() => {
      store$.set({ a: row('a', { name: 'new' }) });
    });
    const after = copiedRows(store$, [], false);
    expect(after[0]).not.toBe(before[0]);
    expect(after[0].name).toBe('new');
  });

  it('does not redraw a reader when a change misses its rows', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a'), b: row('b') });
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useRows(store$, (r) => r.id === 'a');
    });
    const first = result.current;
    const rendersBefore = renders;

    act(() => {
      store$.b.name.set('other');
    });
    expect(renders).toBe(rendersBefore);
    expect(result.current).toBe(first);

    act(() => {
      store$.a.name.set('mine');
    });
    expect(renders).toBe(rendersBefore + 1);
    expect(result.current[0].name).toBe('mine');
  });

  it('sees a row that is added and one that is removed', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a') });
    const { result } = renderHook(() => useRows(store$));
    act(() => {
      store$.b.set(row('b'));
    });
    expect(result.current.map((r) => r.id)).toEqual(['a', 'b']);
    act(() => {
      store$.a.delete();
    });
    expect(result.current.map((r) => r.id)).toEqual(['b']);
  });
});

describe('the copy listener', () => {
  it('lets a synced store close its subscription once the last reader unmounts', async () => {
    let unsubscribed = 0;
    const store$ = observable<Record<string, Row>>(
      synced({
        get: () => ({ a: row('a') }),
        subscribe: () => () => {
          unsubscribed++;
        },
      }),
    );
    const one = renderHook(() => useRows(store$));
    const two = renderHook(() => useRows(store$));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    one.unmount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(unsubscribed).toBe(0);
    two.unmount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(unsubscribed).toBe(1);
  });
});

describe('useRows with active: false', () => {
  it('returns one shared empty array without reading the store, and the rows once active', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a') });
    const { result, rerender } = renderHook(({ active }) => useRows(store$, undefined, { active }), { initialProps: { active: false } });
    const empty = result.current;
    expect(empty).toEqual([]);
    act(() => {
      store$.b.set(row('b'));
    });
    rerender({ active: false });
    expect(result.current).toBe(empty);
    rerender({ active: true });
    expect(result.current.map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('useSlotRows', () => {
  it('returns the same array across renders until a row changes', () => {
    const store$ = observable<Record<string, Row>>({ a: row('a'), b: row('b', { deleted: true }) });
    const store = Object.assign(() => store$, { collection: 'test_rows' }) as unknown as GroupStore<Row>;
    const { result, rerender } = renderHook(() => useSlotRows(store, 'g'));
    const first = result.current;
    expect(first.map((r) => r.id)).toEqual(['a']);
    rerender();
    expect(result.current).toBe(first);
    act(() => {
      store$.a.name.set('A');
    });
    expect(result.current).not.toBe(first);
    expect(result.current[0].name).toBe('A');
  });
});
