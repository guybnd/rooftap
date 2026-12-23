'use client';

// HOUP-123: shared load/add/delete state for an EntityComments surface —
// optimistic insert with rollback-on-failure, optimistic delete with
// restore-on-failure. Both apps/web's entity-comments.tsx (tasks/setup/costs)
// and the new native @homeup/ui EntityComments call this hook so the two
// platforms never fork the comment-state logic, only the markup.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  listEntityComments,
  postEntityComment,
  deleteEntityComment,
  summarizeEntityComments,
  summarizeEntityCommentsBulk,
} from '../comments';
import type { EntityComment, EntityCommentSummary, EntityCommentsTarget, LatestComment } from '../comments';
import { noteCommentsChanged, subscribeCommentsChanged } from '../comments-sheet';
import { envRandomUUID, storeEnvironmentReady } from './store-environment';
import { useReadAgain } from './use-reachable';
import { useTableRealtime, type GroupRowPayload } from './group-realtime';

export interface UseEntityCommentsResult {
  comments: EntityComment[];
  loading: boolean;
  submitting: boolean;
  error: string | null;
  /** The comments could not be read: say so with Try again (`reload`), never "no comments". */
  loadFailed: boolean;
  reload: () => void;
  /** Resolves true on success, false on failure (caller decides whether to restore input text). */
  addComment: (content: string, mentions?: readonly string[]) => Promise<boolean>;
  removeComment: (commentId: string) => Promise<void>;
}

export function useEntityComments(
  supabase: SupabaseClient,
  target: EntityCommentsTarget,
  currentUserId: string | null | undefined,
  onChanged?: () => void,
  /** Someone else's comment came in while the list is open (useCommentsRead's `onArrived`). */
  onArrived?: () => void
): UseEntityCommentsResult {
  const [comments, setComments] = useState<EntityComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const reload = useCallback(() => setTries((n) => n + 1), []);
  const again = useReadAgain(`comments:${target.table}:${target.entityId}`);
  /** The item whose comments are on screen: reading those again shows no spinner. */
  const drawn = useRef('');
  // Posts from this box still in flight, so their echo is not taken twice.
  const posting = useRef<string[]>([]);
  // Posts and deletes: how many began or ended here, how many are on their way, and whether a read crossed one.
  const writes = useRef({ count: 0, open: 0, crossed: false });
  const write = useCallback((step: 1 | -1) => {
    const w = writes.current;
    w.count++;
    w.open += step;
    if (w.open > 0 || !w.crossed) return;
    w.crossed = false;
    setTries((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const item = `${target.table}:${target.entityId}`;
    const before = writes.current.count;
    if (drawn.current !== item) setLoading(true);
    setLoadFailed(false);
    setError(null);
    listEntityComments(supabase, target)
      .then(
        (rows) => {
          if (cancelled) return;
          const w = writes.current;
          if (drawn.current === item && (w.open > 0 || w.count !== before)) {
            // A post or delete crossed this read, so the answer may miss it: read again once it is through.
            if (w.open > 0) w.crossed = true;
            else setTries((n) => n + 1);
            return;
          }
          drawn.current = item;
          setComments(rows);
        },
        () => {
          if (!cancelled && drawn.current !== item) setLoadFailed(true);
        }
      )
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, target.table, target.fkColumn, target.entityId, tries, again]);

  // HOUP-920 (arrive=A): someone else's comment comes in live while the list
  // is open, marked 'arrived' so it plays its move once. Your own echo is
  // skipped: the optimistic copy already shows it. RLS decides which rows
  // reach this device.
  // Your own comments from another device or the Assistant still come in.
  const arrived = useRef(onArrived);
  arrived.current = onArrived;
  const onLive = useCallback(
    (payload: GroupRowPayload) => {
      if (payload.eventType === 'DELETE') {
        const gone = (payload.old as { id?: string } | undefined)?.id;
        // Every household's deletes come by here: only one on show changes anything.
        if (gone) setComments((prev) => (prev.some((c) => c.id === gone) ? prev.filter((c) => c.id !== gone) : prev));
        return;
      }
      if (payload.eventType !== 'INSERT') return;
      const row = payload.new as unknown as EntityComment;
      if (!row?.id) return;
      if (row.user_id === currentUserId) {
        const i = posting.current.indexOf(row.content);
        if (i >= 0) {
          posting.current.splice(i, 1);
          return;
        }
      }
      setComments((prev) => (prev.some((c) => c.id === row.id) ? prev : [{ ...row, fresh: 'arrived' }, ...prev]));
      if (row.user_id !== currentUserId) arrived.current?.();
    },
    [currentUserId]
  );
  useTableRealtime({
    table: target.table,
    filter: `${target.fkColumn}=eq.${target.entityId}`,
    allDeletes: true,
    enabled: !!target.entityId && !!currentUserId && storeEnvironmentReady(),
    onChange: onLive,
  });

  const addComment = useCallback(
    async (content: string, mentions: readonly string[] = []): Promise<boolean> => {
      const trimmed = content.trim();
      if (!trimmed || !currentUserId) return false;

      setSubmitting(true);
      setError(null);
      // Never older than the newest comment shown, so a device clock that runs
      // behind still puts it last, by the box.
      const newest = comments.reduce((m, c) => Math.max(m, Date.parse(c.created_at) || 0), 0);
      const optimistic: EntityComment = {
        id: envRandomUUID(),
        user_id: currentUserId,
        content: trimmed,
        created_at: new Date(Math.max(Date.now(), newest + 1)).toISOString(),
        mentions: mentions.length > 0 ? [...mentions] : null,
        fresh: 'sent',
      };
      setComments((prev) => [optimistic, ...prev]);
      posting.current.push(trimmed);
      write(1);

      try {
        const saved = await postEntityComment(supabase, target, currentUserId, trimmed, mentions);
        // A later echo is caught by its id; drop the in-flight mark.
        const at = posting.current.indexOf(trimmed);
        if (at >= 0) posting.current.splice(at, 1);
        // The echo may have come in first: keep one copy, on the optimistic key.
        setComments((prev) =>
          prev
            .filter((c) => c.id !== saved.id)
            .map((c) => (c.id === optimistic.id ? { ...saved, localKey: optimistic.id, fresh: 'sent' } : c))
        );
        noteCommentsChanged(target.entityId);
        onChanged?.();
        return true;
      } catch {
        const i = posting.current.indexOf(trimmed);
        if (i >= 0) posting.current.splice(i, 1);
        setComments((prev) => prev.filter((c) => c.id !== optimistic.id));
        setError('Failed to post comment. Please try again.');
        return false;
      } finally {
        write(-1);
        setSubmitting(false);
      }
    },
    [supabase, target, currentUserId, onChanged, comments, write]
  );

  const removeComment = useCallback(
    async (commentId: string) => {
      const prev = comments;
      setComments((c) => c.filter((x) => x.id !== commentId));
      write(1);
      try {
        await deleteEntityComment(supabase, target.table, commentId);
        noteCommentsChanged(target.entityId);
        onChanged?.();
      } catch {
        setComments(prev);
      } finally {
        write(-1);
      }
    },
    [supabase, target.table, target.entityId, comments, onChanged, write]
  );

  return { comments, loading, submitting, error, loadFailed, reload, addComment, removeComment };
}

export interface UseEntityCommentCountResult {
  count: number;
  /** HOUP-894: the newest comment, for the row's comment line. */
  latest: LatestComment | null;
  loading: boolean;
  /** Re-fetch (e.g. after the full comment list changes underneath). */
  refresh: () => void;
}

/**
 * HOUP-172: a lightweight head-count for a "Comments" affordance that should
 * only show once a row actually has comments — a count query, not the full
 * `useEntityComments` load, so a list of rows doesn't each pull every
 * comment body just to decide whether to render a chip.
 */
export function useEntityCommentCount(
  supabase: SupabaseClient,
  target: EntityCommentsTarget
): UseEntityCommentCountResult {
  const [summary, setSummary] = useState<EntityCommentSummary>({ count: 0, latest: null });
  const [loading, setLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const again = useReadAgain(`comment-lines:${target.table}:${target.entityId}`);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    summarizeEntityComments(supabase, target)
      .then((s) => {
        if (!cancelled) setSummary(s);
      })
      .catch(() => {
        // A failed load keeps the last summary.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const stop = subscribeCommentsChanged((id) => {
      if (id === target.entityId) setRefreshToken((t) => t + 1);
    });
    return () => {
      cancelled = true;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, target.table, target.fkColumn, target.entityId, refreshToken, again]);

  return { count: summary.count, latest: summary.latest, loading, refresh: () => setRefreshToken((t) => t + 1) };
}

export interface UseEntityCommentCountsResult {
  /** entityId -> comment count (absent id means 0, not "not loaded yet"). */
  counts: Record<string, number>;
  /** HOUP-894: entityId -> its newest comment, for the row's comment line. */
  latest: Record<string, LatestComment>;
  /** entityId -> both together, for a row that takes one prop. */
  summaries: Record<string, EntityCommentSummary>;
  loading: boolean;
  /** Re-fetch (e.g. after a row's expanded panel adds/removes a comment). */
  refresh: () => void;
}

/**
 * HOUP-185: the list-level sibling of `useEntityCommentCount` — one bulk
 * query for every row a list renders, instead of each `TaskRow` firing its
 * own head-count query on mount (N rows -> N parallel queries on a
 * non-virtualized list). The list owns this hook and passes `counts[row.id]
 * ?? 0` down to each row, along with `refresh` for after a comment is
 * added/removed in a row's expanded panel.
 */
export function useEntityCommentCounts(
  /** null while there is no client yet: nothing is read. */
  supabase: SupabaseClient | null,
  table: string,
  fkColumn: string,
  entityIds: string[]
): UseEntityCommentCountsResult {
  const [summaries, setSummaries] = useState<Record<string, EntityCommentSummary>>({});
  const [loading, setLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const idsKey = entityIds.join(',');
  const again = useReadAgain(`comment-lines:${table}:*`);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    setLoading(true);
    summarizeEntityCommentsBulk(supabase, table, fkColumn, entityIds)
      .then((c) => {
        if (cancelled) return;
        setSummaries(c);
        setLoading(false);
      })
      // A failed load keeps the last summaries.
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    const stop = subscribeCommentsChanged((id) => {
      if (entityIds.includes(id)) setRefreshToken((t) => t + 1);
    });
    return () => {
      cancelled = true;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, table, fkColumn, idsKey, refreshToken, again]);

  // The same object until a load lands, so a list that shares it through
  // context (RowCommentsProvider) redraws its rows only when comments change.
  const refresh = useCallback(() => setRefreshToken((t) => t + 1), []);
  return useMemo(() => {
    const counts: Record<string, number> = {};
    const latest: Record<string, LatestComment> = {};
    for (const [id, sum] of Object.entries(summaries)) {
      counts[id] = sum.count;
      if (sum.latest) latest[id] = sum.latest;
    }
    return { counts, latest, summaries, loading, refresh };
  }, [summaries, loading, refresh]);
}
