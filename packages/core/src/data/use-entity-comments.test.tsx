// @vitest-environment jsdom
// HOUP-920: a saved comment keeps its optimistic key, and someone else's
// comment comes in live, marked 'arrived'. Your own echo is skipped.
import * as React from 'react';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureStoreEnvironment } from './store-environment';
import { useEntityComments, type UseEntityCommentsResult } from './use-entity-comments';

type Listen = { event: string; filter?: string };
let listens: { opts: Listen; cb: (p: unknown) => void }[] = [];
// As the server sends them: a delete carries only the id, so a filtered listen never hears it.
const live = (p: { eventType: string; [key: string]: unknown }) =>
  listens.filter(({ opts }) => (p.eventType === 'DELETE' ? !opts.filter : !!opts.filter)).forEach(({ cb }) => cb(p));
const channel = {
  on: vi.fn((_e: string, opts: Listen, cb: (p: unknown) => void) => {
    listens.push({ opts, cb });
    return channel;
  }),
  subscribe: vi.fn(() => channel),
};
configureStoreEnvironment({ supabase: { channel: () => channel, removeChannel: () => Promise.resolve('ok') }, randomUUID: () => 'temp-1' } as never);

const saved = { id: 'row-1', user_id: 'me', content: 'hi', created_at: '2026-12-14T02:00:00Z', mentions: null };
let hold: Promise<void> = Promise.resolve();
let loadError: { message: string } | null = null;
const query = {
  select: () => query,
  eq: () => query,
  order: () => Promise.resolve(loadError ? { data: null, error: loadError } : { data: [], error: null }),
  insert: () => query,
  single: () => hold.then(() => ({ data: saved, error: null })),
};
const supabase = { from: () => query } as never;
const target = { table: 'household_task_comments', fkColumn: 'household_task_id', entityId: 't1' };

const onArrived = vi.fn();
beforeEach(() => {
  listens = [];
  loadError = null;
  hold = Promise.resolve();
  onArrived.mockClear();
});

function Probe({ out }: { out: { current: UseEntityCommentsResult | null } }) {
  out.current = useEntityComments(supabase, target, 'me', undefined, onArrived);
  return null;
}

describe('useEntityComments live and keys (HOUP-920)', () => {
  it('keeps the optimistic key and takes others live', async () => {
    const out = { current: null as UseEntityCommentsResult | null };
    render(React.createElement(Probe, { out }));
    await act(async () => {});
    await act(async () => {
      await out.current!.addComment('hi');
    });
    const mine = out.current!.comments.find((c) => c.id === 'row-1');
    expect(mine?.localKey).toBe('temp-1');
    expect(mine?.fresh).toBe('sent');

    // The echo of the post is not taken twice.
    act(() => live({ eventType: 'INSERT', new: { ...saved, id: 'row-1' } }));
    expect(out.current!.comments).toHaveLength(1);
    // Your own comment from another device (or the Assistant) still comes in.
    act(() => live({ eventType: 'INSERT', new: { ...saved, id: 'row-2', user_id: 'me' } }));
    expect(out.current!.comments).toHaveLength(2);

    act(() => live({ eventType: 'INSERT', new: { ...saved, id: 'row-3', user_id: 'noa', content: 'yes' } }));
    expect(out.current!.comments.find((c) => c.id === 'row-3')?.fresh).toBe('arrived');
  });

  it('keeps one copy when the echo comes in before the post resolves', async () => {
    let release = () => {};
    hold = new Promise((r) => (release = r));
    const out = { current: null as UseEntityCommentsResult | null };
    render(React.createElement(Probe, { out }));
    await act(async () => {});
    let posted: Promise<boolean> = Promise.resolve(true);
    act(() => {
      posted = out.current!.addComment('hi');
    });
    act(() => live({ eventType: 'INSERT', new: { ...saved } }));
    expect(out.current!.comments).toHaveLength(1);
    await act(async () => {
      release();
      await posted;
    });
    expect(out.current!.comments.map((c) => c.id)).toEqual(['row-1']);
  });

  it("takes away a comment its writer deleted, and tells the sheet of one that came in", async () => {
    const out = { current: null as UseEntityCommentsResult | null };
    render(React.createElement(Probe, { out }));
    await act(async () => {});
    act(() => live({ eventType: 'INSERT', new: { ...saved, id: 'row-9', user_id: 'noa' } }));
    expect(out.current!.comments).toHaveLength(1);
    expect(onArrived).toHaveBeenCalledTimes(1);
    // One from another item's list changes nothing.
    act(() => live({ eventType: 'DELETE', old: { id: 'elsewhere' } }));
    expect(out.current!.comments).toHaveLength(1);
    act(() => live({ eventType: 'DELETE', old: { id: 'row-9' } }));
    expect(out.current!.comments).toHaveLength(0);
  });

  it('says a load failed instead of showing no comments, and loads again on reload', async () => {
    loadError = { message: 'Failed to fetch' };
    const out = { current: null as UseEntityCommentsResult | null };
    render(React.createElement(Probe, { out }));
    await act(async () => {});
    expect(out.current).toMatchObject({ loadFailed: true, loading: false });
    loadError = null;
    await act(async () => out.current!.reload());
    expect(out.current).toMatchObject({ loadFailed: false, loading: false });
  });
});
