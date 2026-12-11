'use client';
// HOUP-893: the hooks over comment-reads.ts. useCommentsRead gives the comments
// sheet the time I last read an item (so it marks what is new) and then marks
// it read; useUnreadComments lists the items with new comments for Home.
import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { COMMENT_KINDS, type CommentKind } from '../comments-sheet';
import {
  fetchCommentRead,
  fetchUnreadComments,
  markCommentsRead,
  newCommentsSince,
  subscribeCommentReads,
  type UnreadComments,
} from '../comment-reads';
import { useModules } from '../modules-store';

/**
 * When I last read this item's comments, as the sheet opened (with no mark,
 * 30 days ago), or undefined while loading or on a server without read marks (so nothing is
 * marked new). Opening marks the item read.
 */
export function useCommentsRead(
  supabase: SupabaseClient,
  me: string | null | undefined,
  kind: CommentKind,
  entityId: string
): string | undefined {
  const supported = useModules().server('comments.reads');
  const [since, setSince] = useState<string | undefined>(undefined);
  useEffect(() => {
    setSince(undefined);
    if (!supported || !me) return;
    let live = true;
    void (async () => {
      try {
        const last = await fetchCommentRead(supabase, me, kind, entityId);
        if (!live) return;
        setSince(newCommentsSince(last));
        await markCommentsRead(supabase, me, kind, entityId);
      } catch {
        // No marks: nothing shows as new, the comments still show.
      }
    })();
    return () => {
      live = false;
    };
  }, [supabase, me, kind, entityId, supported]);
  return since;
}

export interface UseUnreadCommentsResult {
  items: UnreadComments[];
  refresh: () => void;
}

/** Items with comments by others I have not opened since, newest first, in modules that are on. */
export function useUnreadComments(
  supabase: SupabaseClient,
  groupId: string | null | undefined,
  /** The app's "came back to the screen" signal (window focus, app active), so the card catches up. */
  onReturn?: (refresh: () => void) => () => void
): UseUnreadCommentsResult {
  const modules = useModules();
  const supported = modules.server('comments.reads');
  const [items, setItems] = useState<UnreadComments[]>([]);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => subscribeCommentReads(refresh), [refresh]);
  useEffect(() => onReturn?.(refresh), [onReturn, refresh]);
  useEffect(() => {
    if (!supported || !groupId) {
      setItems([]);
      return;
    }
    let live = true;
    fetchUnreadComments(supabase, groupId)
      .then((rows) => {
        if (live) setItems(rows);
      })
      .catch(() => {
        if (live) setItems([]);
      });
    return () => {
      live = false;
    };
  }, [supabase, groupId, supported, tick]);
  const on = modules.enabled;
  return { items: items.filter((i) => on.has(COMMENT_KINDS[i.kind].module)), refresh };
}
