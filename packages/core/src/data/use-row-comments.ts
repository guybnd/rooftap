'use client';
// HOUP-894 (badge B): the comment line for rows that a list draws itself (the
// Costs overview lines). The list loads every row's summary once and shares it
// through RowCommentsContext; each row asks useRowCommentLine for its line.
import { createContext, useContext } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { commentLineParts, openCommentsSheet, type CommentKind } from '../comments-sheet';
import type { LatestComment } from '../comments';
import { useCommentsUnread } from './use-comment-reads';

export interface RowComments {
  counts: Record<string, number>;
  latest: Record<string, LatestComment>;
  refresh: () => void;
}

export const RowCommentsContext = createContext<RowComments | null>(null);

type Profiles = Parameters<typeof commentLineParts>[2];

/** The row's comment line and what a tap on it does, or null with no comments. */
export function useRowCommentLine(
  supabase: SupabaseClient,
  kind: CommentKind,
  item: { id: string; groupId: string | null; title: string } | null,
  me: string | null | undefined,
  profiles: Profiles
): (NonNullable<ReturnType<typeof commentLineParts>> & { onOpen: () => void }) | null {
  const shared = useContext(RowCommentsContext);
  const id = item?.id ?? '';
  const latest = shared?.latest[id] ?? null;
  const unread = useCommentsUnread(supabase, item?.groupId, kind, id, latest?.created_at);
  if (!item || !shared) return null;
  const line = commentLineParts({ count: shared.counts[id] ?? 0, latest }, me, profiles, unread);
  if (!line) return null;
  return { ...line, onOpen: () => openCommentsSheet({ kind, entityId: item.id, title: item.title, onChanged: shared.refresh }) };
}
