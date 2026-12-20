'use client';
// HOUP-894 (badge B): the comment line for rows that a list draws itself (the
// Costs overview lines). The list loads every row's summary once and shares it
// through RowCommentsContext; each row asks useRowCommentLine for its line.
// RowCommentsProvider owns the load, so when it lands only the rows that
// read it redraw, not the whole list or page around them.
import { createContext, createElement, useContext, useImperativeHandle, type ReactNode, type Ref } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { commentLineParts, openCommentsSheet, type CommentKind } from '../comments-sheet';
import type { LatestComment } from '../comments';
import { useCommentsUnread } from './use-comment-reads';
import { useEntityCommentCounts } from './use-entity-comments';

export interface RowComments {
  counts: Record<string, number>;
  latest: Record<string, LatestComment>;
  refresh: () => void;
}

export const RowCommentsContext = createContext<RowComments | null>(null);

/**
 * Loads every row's comment summary once (one query for `entityIds`) and
 * shares it with the rows under it. The load is owned here, not by the
 * list's screen, so its answer redraws only the rows that show a comment
 * line. `handle` gives the screen the latest counts and refresh for a menu
 * it builds on a press (a row's hold menu shows the count).
 */
export function RowCommentsProvider({
  supabase,
  table,
  fkColumn,
  entityIds,
  handle,
  children,
}: {
  supabase: SupabaseClient;
  table: string;
  fkColumn: string;
  entityIds: string[];
  handle?: Ref<RowComments>;
  children: ReactNode;
}) {
  const value = useEntityCommentCounts(supabase, table, fkColumn, entityIds);
  useImperativeHandle(handle, () => value, [value]);
  return createElement(RowCommentsContext.Provider, { value }, children);
}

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
