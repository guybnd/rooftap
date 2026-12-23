// @vitest-environment jsdom
// Comments read as they came in stayed "new" on Home: only opening the sheet
// marked an item read.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const marks = vi.hoisted(() => ({ count: 0, fails: false }));
vi.mock('../comment-reads', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../comment-reads')>()),
  fetchCommentRead: async () => '2026-12-01T00:00:00Z',
  markCommentsRead: async () => {
    if (marks.fails) throw new Error('offline');
    marks.count++;
  },
}));

import { configureStoreEnvironment } from './store-environment';
import { useCommentsRead } from './use-comment-reads';

let foreground = true;
configureStoreEnvironment({ isForeground: () => foreground } as never);
const supabase = {} as never;
const open = async () => {
  const hook = renderHook(() => useCommentsRead(supabase, 'me', 'task', 't1'));
  await act(async () => {});
  return hook;
};

beforeEach(() => {
  marks.count = 0;
  marks.fails = false;
  foreground = true;
});

describe('useCommentsRead', () => {
  it('marks the item read on open and again for each comment that comes in', async () => {
    const { result, unmount } = await open();
    expect(marks.count).toBe(1);
    await act(async () => result.current.onArrived());
    expect(marks.count).toBe(2);
    // What was new when the sheet opened stays marked New.
    expect(result.current.since).toBe('2026-12-01T00:00:00Z');
    unmount();
    expect(marks.count).toBe(2);
  });

  it('marks one that came in out of sight, or failed to mark, when the sheet closes', async () => {
    const { result, unmount } = await open();
    foreground = false;
    await act(async () => result.current.onArrived());
    expect(marks.count).toBe(1);
    unmount();
    expect(marks.count).toBe(2);
  });
});
