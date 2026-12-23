'use client';
// HOUP-892: the open comments sheet, for the one host each app mounts.
import { useSyncExternalStore } from 'react';
import { getCommentsSheet, subscribeCommentsSheet, type CommentsSheetTarget } from '../comments-sheet';

export function useCommentsSheet(): CommentsSheetTarget | null {
  return useSyncExternalStore(subscribeCommentsSheet, getCommentsSheet, getCommentsSheet);
}
