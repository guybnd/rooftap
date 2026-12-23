'use client';
// HOUP-893: the hooks over comment-reads.ts. useCommentsRead gives the comments
// sheet the time I last read an item (so it marks what is new) and then marks
// it read; useUnreadComments lists the items with new comments for Home.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
import { authGateway } from '../auth/gateway';
import { reportError } from '../report';
import { getStoreEnvironment, storeEnvironmentReady } from './store-environment';

export interface CommentsRead {
  /**
   * When I last read this item's comments, as the sheet opened (with no mark,
   * 30 days ago), or undefined while loading or on a server without read marks
   * (so nothing is marked new).
   */
  since: string | undefined;
  /** Someone's comment came in while the sheet is open: I am reading it now. */
  onArrived: () => void;
}

/**
 * Opening an item's comments marks it read, and so does each comment that
 * comes in while they are open. One that lands while the app is out of sight
 * counts as read once the sheet closes, not before.
 */
export function useCommentsRead(
  supabase: SupabaseClient,
  me: string | null | undefined,
  kind: CommentKind,
  entityId: string
): CommentsRead {
  const supported = useModules().server('comments.reads');
  const [since, setSince] = useState<string | undefined>(undefined);
  /** A comment came in that is not marked read yet. */
  const owed = useRef(false);
  const mark = useCallback(async () => {
    if (!supported || !me) return;
    owed.current = false;
    try {
      await markCommentsRead(supabase, me, kind, entityId);
    } catch {
      owed.current = true;
    }
  }, [supabase, me, kind, entityId, supported]);
  useEffect(() => {
    setSince(undefined);
    if (!supported || !me) return;
    let live = true;
    void (async () => {
      try {
        const last = await fetchCommentRead(supabase, me, kind, entityId);
        if (!live) return;
        setSince(newCommentsSince(last));
        await mark();
      } catch {
        // No marks: nothing shows as new, the comments still show.
      }
    })();
    return () => {
      live = false;
      if (owed.current) void mark();
    };
  }, [supabase, me, kind, entityId, supported, mark]);
  const onArrived = useCallback(() => {
    owed.current = true;
    if (!storeEnvironmentReady() || getStoreEnvironment().isForeground()) void mark();
  }, [mark]);
  return { since, onArrived };
}

export interface UseUnreadCommentsResult {
  items: UnreadComments[];
  refresh: () => void;
}

// One list per household and person, shared by Home's card and every row's
// dot, so a list of rows costs one query, not one each. It is a snapshot:
// it reloads when its first user mounts after none were mounted, when an item
// is marked read, when a row shows a comment newer than the snapshot, and when
// the signed-in person changes.
const unread = {
  groupId: null as string | null,
  items: [] as UnreadComments[],
  byKey: new Map<string, UnreadComments>(),
  inFlight: 0,
  pending: null as string | null,
  /** A reload asked for while one was on its way runs after it. */
  again: false,
  /** The last household loaded, so a change of person reloads it. */
  lastGroupId: null as string | null,
  listeners: new Set<() => void>(),
  client: null as SupabaseClient | null,
  user: undefined as string | null | undefined,
  watching: false,
};

const unreadKey = (kind: CommentKind, entityId: string) => `${kind}:${entityId}`;

function emit(): void {
  unread.listeners.forEach((l) => l());
}

function resetUnread(): void {
  unread.inFlight++;
  unread.groupId = null;
  unread.items = [];
  unread.byKey = new Map();
  unread.pending = null;
  emit();
  // Screens still on show reload the list as the new person.
  if (unread.client && unread.lastGroupId) loadUnread(unread.client, unread.lastGroupId);
}

// Opening an item's comments reloads the list once, for every user of it.
// A change of the signed-in person drops the list, as it is theirs.
function watchReads(supabase: SupabaseClient): void {
  if (unread.watching) return;
  unread.watching = true;
  subscribeCommentReads(() => {
    if (unread.client && unread.groupId) loadUnread(unread.client, unread.groupId);
  });
  // A client with no auth listener (a test stub) just skips it.
  try {
    authGateway.onAuthStateChange(supabase, (_event, session) => {
      const user = session?.user?.id ?? null;
      if (unread.user !== undefined && user !== unread.user) resetUnread();
      unread.user = user;
    });
  } catch {
    // Nothing to listen to.
  }
}

function loadUnread(supabase: SupabaseClient, groupId: string): void {
  const run = ++unread.inFlight;
  unread.client = supabase;
  unread.pending = groupId;
  unread.lastGroupId = groupId;
  unread.again = false;
  watchReads(supabase);
  fetchUnreadComments(supabase, groupId)
    .then((rows) => {
      if (run !== unread.inFlight) return;
      unread.groupId = groupId;
      unread.items = rows;
      unread.byKey = new Map(rows.map((r) => [unreadKey(r.kind, r.entityId), r]));
      emit();
    })
    .catch((err) => reportError('comment-reads: load unread', err))
    .finally(() => {
      // A failed load leaves the next mount free to try again.
      if (run !== unread.inFlight) return;
      unread.pending = null;
      if (unread.again) loadUnread(supabase, groupId);
    });
}

function subscribeUnread(listener: () => void): () => void {
  unread.listeners.add(listener);
  return () => {
    unread.listeners.delete(listener);
  };
}

/** Loads the household's list unless this snapshot is current or on its way. */
function ensureUnread(supabase: SupabaseClient, groupId: string, fresh: boolean): void {
  if (unread.pending === groupId) {
    if (fresh) unread.again = true;
    return;
  }
  if (fresh || unread.groupId !== groupId) loadUnread(supabase, groupId);
}

/** Items with comments by others I have not opened since, newest first, in modules that are on. */
export function useUnreadComments(
  supabase: SupabaseClient,
  groupId: string | null | undefined,
  /** The app's "came back to the screen" signal (window focus, app active), so the list catches up. */
  onReturn?: (refresh: () => void) => () => void
): UseUnreadCommentsResult {
  const modules = useModules();
  const supported = modules.server('comments.reads');
  const items = useSyncExternalStore(subscribeUnread, () => unread.items, () => unread.items);
  const refresh = useCallback(() => {
    if (supported && groupId) loadUnread(supabase, groupId);
  }, [supabase, groupId, supported]);
  // Home mounting is a fresh look, so it reloads (once for all mounts at a time).
  useEffect(() => {
    if (supported && groupId) ensureUnread(supabase, groupId, true);
  }, [supabase, groupId, supported]);
  useEffect(() => onReturn?.(refresh), [onReturn, refresh]);
  const on = modules.enabled;
  const list = supported && groupId && unread.groupId === groupId ? items : [];
  return { items: list.filter((i) => on.has(COMMENT_KINDS[i.kind].module)), refresh };
}

let rowsMounted = 0;
// The newest comment each row last showed. A row whose newest comment changes
// while on screen reloads the list once (no clock compare, so a phone clock
// that is off never loops or misses one).
const seenLatest = new Map<string, string>();

/**
 * HOUP-894: this item's unread comments by others (the row's pink dot and the
 * comment it names), or null. A row re-renders only when its own entry changes.
 * `latestAt` is the newest comment the row shows: when it changes, the list
 * reloads, so a new comment never shows as read.
 */
export function useCommentsUnread(
  supabase: SupabaseClient,
  groupId: string | null | undefined,
  kind: CommentKind,
  entityId: string,
  latestAt?: string | null
): UnreadComments | null {
  const modules = useModules();
  const supported = modules.server('comments.reads');
  const on = modules.enabled.has(COMMENT_KINDS[kind].module);
  const key = unreadKey(kind, entityId);
  const entry = useSyncExternalStore(
    subscribeUnread,
    () => unread.byKey.get(key) ?? null,
    () => null
  );
  // The first row after none were on screen takes a fresh list.
  useEffect(() => {
    if (!supported || !groupId) return;
    rowsMounted++;
    ensureUnread(supabase, groupId, rowsMounted === 1);
    return () => {
      rowsMounted--;
    };
  }, [supabase, groupId, supported]);
  useEffect(() => {
    if (!supported || !groupId || !latestAt) return;
    const before = seenLatest.get(key);
    seenLatest.set(key, latestAt);
    if (before !== undefined && before !== latestAt) ensureUnread(supabase, groupId, true);
  }, [supabase, groupId, supported, latestAt, key]);
  return supported && on && groupId && unread.groupId === groupId ? entry : null;
}
