// HOUP-893 (row comments, unread B): a comment is new for you until you open
// that item's comments, per person. The marks live in comment_reads (one row
// per person and item); unread_comments() lists the items with comments by
// others since your mark, for Home's "New comments" card and the rows.
import type { SupabaseClient } from '@supabase/supabase-js';
import { COMMENT_KINDS, type CommentKind } from './comments-sheet';

export interface UnreadComments {
  kind: CommentKind;
  entityId: string;
  title: string;
  /** Who can see the item, so @ in its sheet offers only them. */
  privacy: { private: boolean; owner: string | null };
  lastCommentId: string;
  lastUserId: string;
  lastContent: string;
  lastAt: string;
  count: number;
}

interface UnreadRow {
  kind: string;
  entity_id: string;
  title: string;
  is_private: boolean | null;
  owner_id: string | null;
  last_comment_id: string;
  last_user_id: string;
  last_content: string;
  last_at: string;
  unread_count: number | string;
}

function isKind(kind: string): kind is CommentKind {
  return kind in COMMENT_KINDS;
}

/** Rows from unread_comments(), newest first, kinds this app knows only. */
export function toUnreadComments(rows: readonly UnreadRow[] | null | undefined): UnreadComments[] {
  return (rows ?? [])
    .filter((r) => isKind(r.kind))
    .map((r) => ({
      kind: r.kind as CommentKind,
      entityId: r.entity_id,
      title: r.title,
      privacy: { private: !!r.is_private, owner: r.owner_id },
      lastCommentId: r.last_comment_id,
      lastUserId: r.last_user_id,
      lastContent: r.last_content,
      lastAt: r.last_at,
      count: Number(r.unread_count) || 0,
    }))
    .sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt));
}

export async function fetchUnreadComments(supabase: SupabaseClient, groupId: string): Promise<UnreadComments[]> {
  const { data, error } = await supabase.rpc('unread_comments', { p_group_id: groupId });
  if (error) throw error;
  return toUnreadComments(data as UnreadRow[] | null);
}

/** How far back a comment can be new, as unread_comments() counts it. */
export const NEW_COMMENT_DAYS = 30;

/** When I last opened this item's comments: null if never. */
export async function fetchCommentRead(supabase: SupabaseClient, me: string, kind: CommentKind, entityId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('comment_reads')
    .select('last_read_at')
    .eq('user_id', me)
    .eq('entity_table', COMMENT_KINDS[kind].table)
    .eq('entity_id', entityId)
    .maybeSingle();
  if (error) throw error;
  return (data as { last_read_at: string } | null)?.last_read_at ?? null;
}

/**
 * The time a comment must be after to show as new: my mark, or with no mark
 * the same 30-day window Home's card uses, so an old thread never lights up.
 */
export function newCommentsSince(lastRead: string | null, now: number = Date.now()): string {
  return lastRead ?? new Date(now - NEW_COMMENT_DAYS * 86_400_000).toISOString();
}

const readListeners = new Set<() => void>();

/** Runs when I open an item's comments, so the unread lists refresh. */
export function subscribeCommentReads(listener: () => void): () => void {
  readListeners.add(listener);
  return () => {
    readListeners.delete(listener);
  };
}

/** Marks this item's comments read for me, now. */
export async function markCommentsRead(supabase: SupabaseClient, me: string, kind: CommentKind, entityId: string): Promise<void> {
  const { error } = await supabase
    .from('comment_reads')
    .upsert(
      // last_read_at is set by the server (trigger comment_reads_server_time).
      { user_id: me, entity_table: COMMENT_KINDS[kind].table, entity_id: entityId, last_read_at: new Date().toISOString() },
      { onConflict: 'user_id,entity_table,entity_id' }
    );
  if (error) throw error;
  readListeners.forEach((l) => l());
}
