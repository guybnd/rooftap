'use client';
// HOUP-892: the open comments sheet, for the one host each app mounts.
import { useEffect, useSyncExternalStore } from 'react';
import {
  getCommentsSheet,
  openCommentsSheetForPush,
  subscribeCommentsSheet,
  type CommentsSheetTarget,
} from '../comments-sheet';

export function useCommentsSheet(): CommentsSheetTarget | null {
  return useSyncExternalStore(subscribeCommentsSheet, getCommentsSheet, getCommentsSheet);
}

/**
 * HOUP-918: a comment push's deep link (`?focus=<id>&comment=<id>`) opens the
 * item's comments sheet at that comment, from the screen, as soon as the item
 * is in the store. Before, only the item's row opened it when it mounted, and
 * a row that never mounted (a long list not scrolled yet, a filter, a group
 * still shut) left the person on the list with nothing open. Pass null while
 * the item is not loaded. The row's own open (with its count refresh) still
 * wins when it runs first: openCommentsSheetForPush opens each comment once.
 */
export function useCommentsSheetForPush(target: CommentsSheetTarget | null, commentId: string | null | undefined): void {
  const key = target ? `${target.kind}:${target.entityId}` : null;
  useEffect(() => {
    if (!target || !commentId) return;
    openCommentsSheetForPush({ ...target, highlightId: commentId });
    // The target object is rebuilt each render; the item and comment decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, commentId]);
}
