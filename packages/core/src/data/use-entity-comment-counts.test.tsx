// @vitest-environment jsdom
// useEntityCommentCounts hands a list the same counts, latest and refresh until a load changes them,
// so memoised rows that take them don't all redraw on every render of the list.
import { renderHook, waitFor } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../comments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../comments')>()),
  summarizeEntityCommentsBulk: vi.fn(async () => ({ t1: { count: 2, latest: null } })),
}));

import { useEntityCommentCounts } from './use-entity-comments';

describe('useEntityCommentCounts', () => {
  it('returns the same object across renders once loaded', async () => {
    const supabase = {} as SupabaseClient;
    const ids = ['t1'];
    const { result, rerender } = renderHook(() => useEntityCommentCounts(supabase, 'task_comments', 'task_id', ids));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const first = result.current;
    expect(first.counts).toEqual({ t1: 2 });
    rerender();
    expect(result.current).toBe(first);
    expect(result.current.refresh).toBe(first.refresh);
  });
});
