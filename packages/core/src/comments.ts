// HOUP-123: shared comment CRUD for entity-comment tables. `household_task_comments`,
// `setup_item_comments`, and `cost_item_comments` all share this exact
// (id, user_id, content, created_at, <fk>) shape — promoted out of
// apps/web/src/components/entity-comments.tsx (which was the sole implementation)
// so the mobile tasks Comments portal chip doesn't fork this logic.

// Every read here throws when it fails: an empty answer would say "no comments"
// about an item that has some.

import type { SupabaseClient } from '@supabase/supabase-js';
import { readAllRows } from './data/read-all-rows';
import { answered, keepEntries, keptEntries, keptRead, readOrKept } from './data/kept-reads';

export interface EntityComment {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  /** HOUP-876: the people the comment tags (comment-mentions.ts). Null on older rows and servers. */
  mentions?: string[] | null;
  /** HOUP-920, in memory only: the key of the optimistic copy a saved comment replaced. */
  localKey?: string;
  /** HOUP-920, in memory only: posted from this box just now ('sent') or come in live from someone else ('arrived'), so it plays its move once. */
  fresh?: 'sent' | 'arrived';
}

export interface EntityCommentsTarget {
  /** Comments table, e.g. "household_task_comments" */
  table: string;
  /** Foreign-key column on that table, e.g. "household_task_id" */
  fkColumn: string;
  /** The parent entity's id. */
  entityId: string;
}

export async function listEntityComments(
  supabase: SupabaseClient,
  target: EntityCommentsTarget
): Promise<EntityComment[]> {
  return keptRead(`comments:${target.table}:${target.entityId}`, async () =>
    answered<EntityComment>(
      await supabase.from(target.table).select('*').eq(target.fkColumn, target.entityId).order('created_at', { ascending: false })
    )
  );
}

/** HOUP-172: a head-count query (no row bodies) — for gating a "Comments" affordance on count>0 without fetching every comment just to check it's non-empty. */
export async function countEntityComments(
  supabase: SupabaseClient,
  target: EntityCommentsTarget
): Promise<number> {
  const { count, error } = await supabase
    .from(target.table)
    .select('id', { count: 'exact', head: true })
    .eq(target.fkColumn, target.entityId);
  if (error) throw error;
  return count ?? 0;
}

/**
 * HOUP-185: the list-level sibling of `countEntityComments` — one query for
 * every entity in a list instead of a per-row head-count query each. Fetches
 * only the fk column (no row bodies, no `count: 'exact'` per row) and tallies
 * client-side, so a list of N rows costs one round trip instead of N (one per
 * 1000 comments: the API answers with no more at once).
 */
export async function countEntityCommentsBulk(
  supabase: SupabaseClient,
  table: string,
  fkColumn: string,
  entityIds: string[]
): Promise<Record<string, number>> {
  if (entityIds.length === 0) return {};
  const rows = answered<Record<string, string>>(
    await readAllRows<Record<string, string>>(() => supabase.from(table).select(`id, ${fkColumn}`).in(fkColumn, entityIds))
  );
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const id = row[fkColumn];
    counts[id] = (counts[id] ?? 0) + 1;
  }
  return counts;
}

/** HOUP-894: a row's comment line: how many comments, and the newest. */
export interface LatestComment {
  user_id: string;
  content: string;
  created_at: string;
}
export interface EntityCommentSummary {
  count: number;
  latest: LatestComment | null;
}

/** Count and newest comment per item, from rows sorted newest first. */
export function summarizeCommentRows(rows: readonly (LatestComment & Record<string, unknown>)[], fkColumn: string): Record<string, EntityCommentSummary> {
  const out: Record<string, EntityCommentSummary> = {};
  for (const r of rows) {
    const id = r[fkColumn] as string;
    const s = out[id];
    if (s) s.count += 1;
    else out[id] = { count: 1, latest: { user_id: r.user_id, content: r.content, created_at: r.created_at } };
  }
  return out;
}

/** Where this device keeps the comment lines of one kind of item, one entry per item. */
const summaryKey = (table: string) => `comment-lines:${table}`;

async function readSummary(supabase: SupabaseClient, target: EntityCommentsTarget): Promise<EntityCommentSummary> {
  const { data, count, error } = await supabase
    .from(target.table)
    .select('user_id, content, created_at', { count: 'exact' })
    .eq(target.fkColumn, target.entityId)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  const latest = ((data ?? []) as LatestComment[])[0] ?? null;
  return { count: count ?? (latest ? 1 : 0), latest };
}

/** One item's count and newest comment, in one query. */
export function summarizeEntityComments(supabase: SupabaseClient, target: EntityCommentsTarget): Promise<EntityCommentSummary> {
  const key = summaryKey(target.table);
  const id = target.entityId;
  return readOrKept<EntityCommentSummary>(`${key}:${id}`, {
    held: () => keptEntries<EntityCommentSummary>(key, [id])[id],
    read: () => readSummary(supabase, target),
    keep: (summary) => keepEntries(key, { [id]: summary }),
  });
}

/** How many newest comments the list query reads for the lines (the rest come one by one). */
export const BULK_LATEST_ROWS = 200;
/** At most this many items past that cap get their own query; the rest show their count only. */
export const BULK_LATEST_FALLBACK = 20;

/**
 * Every listed item's count and newest comment (the list-level sibling). Counts
 * come from a light id-only query; the newest comments from one capped query,
 * and an item whose newest comment falls past that cap gets its own small query,
 * so a busy household never loses a line.
 */
export async function summarizeEntityCommentsBulk(
  supabase: SupabaseClient,
  table: string,
  fkColumn: string,
  entityIds: string[]
): Promise<Record<string, EntityCommentSummary>> {
  if (entityIds.length === 0) return {};
  const key = summaryKey(table);
  return readOrKept(`${key}:*:${entityIds.join()}`, {
    // Nothing kept is not "no comments": then it throws.
    held: () => {
      const held = Object.entries(keptEntries<EntityCommentSummary>(key, entityIds));
      return held.length ? Object.fromEntries(held.filter(([, s]) => s.count > 0)) : undefined;
    },
    read: () => readSummaries(supabase, table, fkColumn, entityIds),
    // An item with no comment is kept as such, so an old line does not come back offline.
    keep: (out) => keepEntries(key, Object.fromEntries(entityIds.map((id) => [id, out[id] ?? { count: 0, latest: null }]))),
  });
}

async function readSummaries(
  supabase: SupabaseClient,
  table: string,
  fkColumn: string,
  entityIds: string[]
): Promise<Record<string, EntityCommentSummary>> {
  const [ids, newest] = await Promise.all([
    readAllRows<Record<string, string>>(() => supabase.from(table).select(`id, ${fkColumn}`).in(fkColumn, entityIds)),
    supabase
      .from(table)
      .select(`${fkColumn}, user_id, content, created_at`)
      .in(fkColumn, entityIds)
      .order('created_at', { ascending: false })
      .limit(BULK_LATEST_ROWS),
  ]);
  if (ids.error) throw ids.error;
  if (newest.error) throw newest.error;
  const latest = summarizeCommentRows((newest.data ?? []) as unknown as (LatestComment & Record<string, unknown>)[], fkColumn);
  const out: Record<string, EntityCommentSummary> = {};
  for (const r of ids.data ?? []) {
    const id = r[fkColumn];
    const s = out[id];
    if (s) s.count += 1;
    else out[id] = { count: 1, latest: latest[id]?.latest ?? null };
  }
  // A comment written between the two reads: only the newest query saw it.
  for (const [id, s] of Object.entries(latest)) {
    const o = out[id];
    if (!o) out[id] = s;
    else if (o.count < s.count) o.count = s.count;
  }
  const missing = Object.keys(out)
    .filter((id) => !out[id].latest)
    .slice(0, BULK_LATEST_FALLBACK);
  await Promise.all(
    missing.map(async (id) => {
      out[id] = await readSummary(supabase, { table, fkColumn, entityId: id });
    })
  );
  return out;
}

export async function postEntityComment(
  supabase: SupabaseClient,
  target: EntityCommentsTarget,
  userId: string,
  content: string,
  mentions: readonly string[] = []
): Promise<EntityComment> {
  // A comment that tags nobody leaves `mentions` out, so it still saves on a
  // server from before the column (server feature comments.mentions).
  const row: Record<string, unknown> = { [target.fkColumn]: target.entityId, user_id: userId, content };
  if (mentions.length > 0) row.mentions = [...mentions];
  const { data, error } = await supabase
    .from(target.table)
    .insert(row)
    .select()
    .single();
  if (error) throw error;
  return data as EntityComment;
}

export async function deleteEntityComment(
  supabase: SupabaseClient,
  table: string,
  commentId: string
): Promise<void> {
  const { error } = await supabase.from(table).delete().eq('id', commentId);
  if (error) throw error;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** An update's date for its byline (HOUP-837): "today", "Dec 2", or "Dec 2, 2025" in another year. Local time. */
export function commentDateLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) return 'today';
  const base = `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}

/** Whether an update was written while its item waited (its dot wears the Waiting on yellow). */
export function writtenWhileWaiting(comment: Pick<EntityComment, 'created_at'>, waitingSince: string | null | undefined): boolean {
  return !!waitingSince && comment.created_at >= waitingSince;
}
