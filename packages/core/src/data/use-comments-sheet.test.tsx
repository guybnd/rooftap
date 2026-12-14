// @vitest-environment jsdom
// HOUP-918: a comment push opens the item's comments sheet from the screen,
// once the item is loaded, whether or not its row ever mounts.
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { closeCommentsSheet, getCommentsSheet, type CommentsSheetTarget } from '../comments-sheet';
import { useCommentsSheetForPush } from './use-comments-sheet';

const todo: CommentsSheetTarget = { kind: 'task', entityId: 't1', title: 'Book the plumber' };

afterEach(() => closeCommentsSheet());

describe('useCommentsSheetForPush', () => {
  it('waits for the item, then opens its sheet at the comment', () => {
    const { rerender } = renderHook(({ target }) => useCommentsSheetForPush(target, 'c-wait'), {
      initialProps: { target: null as CommentsSheetTarget | null },
    });
    expect(getCommentsSheet()).toBeNull();
    rerender({ target: todo });
    expect(getCommentsSheet()).toMatchObject({ kind: 'task', entityId: 't1', highlightId: 'c-wait' });
  });

  it('opens nothing with no comment in the link', () => {
    renderHook(() => useCommentsSheetForPush(todo, null));
    expect(getCommentsSheet()).toBeNull();
  });

  it('does not come back after it was closed', () => {
    const { rerender } = renderHook(({ title }) => useCommentsSheetForPush({ ...todo, title }, 'c-once'), {
      initialProps: { title: 'a' },
    });
    expect(getCommentsSheet()?.highlightId).toBe('c-once');
    closeCommentsSheet();
    rerender({ title: 'b' });
    expect(getCommentsSheet()).toBeNull();
  });
});
