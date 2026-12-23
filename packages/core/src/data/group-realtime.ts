'use client';

// HOUP-911: the one realtime door. Web and phone each had their own copy of
// this hook, differing only in where the Supabase client came from and the
// phone's perf marks. Both now read the client from the store environment
// (each app registers it once at startup) and the phone's marks go through
// its optional `trace`.
import { useCallback, useEffect, useRef } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { getStoreEnvironment } from './store-environment';

export type GroupRow = { [key: string]: unknown };
export type GroupRowPayload = RealtimePostgresChangesPayload<GroupRow>;

export interface GroupTableRealtimeOptions {
  /** Postgres table name, e.g. 'grocery_items'. Must be in the supabase_realtime publication. */
  table: string;
  /** Group to scope the subscription to. Subscription is inert until this is set. */
  groupId: string | null | undefined;
  /** Set false to temporarily disable (e.g. while a section is hidden). Defaults true. */
  enabled?: boolean;
  /** Called for every insert/update/delete on `table` for rows in this group. */
  onChange: (payload: GroupRowPayload) => void;
}

// HOUP-258: monotonic suffix that makes every subscription's topic unique.
// `RealtimeClient.channel(topic)` dedupes by topic and hands back an ALREADY
// SUBSCRIBED channel when one with that topic is still registered, while
// `removeChannel()` is async (it awaits `unsubscribe()` before `teardown()`
// drops it from the registry). A screen that unmounts and remounts faster than
// that teardown resolves (react-freeze page swaps on the phone, StrictMode's
// double effect and fast route remounts on web) got the live channel back, and
// `.on('postgres_changes', …)` throws on a joined channel ("cannot add
// `postgres_changes` callbacks … after `subscribe()`"). A per-subscription
// topic means `channel()` always returns a fresh, closed channel, which is what
// the cleanup (it removes the channel it created) assumes it owns. It also
// stops two components on the same (table, groupId) from sharing one channel,
// where whichever unmounted first killed the other's subscription.
let subscriptionSeq = 0;

export interface TableRealtimeOptions {
  /** One table, or several that share the one handler. Each must be in the supabase_realtime publication. */
  table: string | readonly string[];
  /** A server-side row filter such as `user_id=eq.<id>`. RLS still decides which rows arrive. */
  filter?: string;
  /**
   * With a filter: hear every delete on the table too. A delete carries only
   * the row's id, so the filter drops it; match it by id in `onChange`.
   */
  allDeletes?: boolean;
  /** Set false to keep the subscription off. Defaults true. */
  enabled?: boolean;
  /** Called for every insert/update/delete on the table(s). */
  onChange: (payload: GroupRowPayload) => void;
  /** Topic middle part; defaults to the table names and filter. */
  topicKey?: string;
}

/**
 * Subscribe to realtime row changes on one or more tables.
 *
 * One channel per hook instance (topic suffixed with a process-unique id),
 * constrained by RLS (members only receive rows they can read) and by
 * `filter` when given. The channel is torn down on unmount or when the
 * tables, filter or enabled change.
 *
 * The latest `onChange` is kept in a ref so passing a fresh closure each render
 * does NOT resubscribe.
 *
 * Note: filtered DELETE events require the table to have `replica identity
 * full` so the old row still carries the filtered column. For a table without
 * it, leave `filter` off or pass `allDeletes`.
 */
export function useTableRealtime({ table, filter, allDeletes = false, enabled = true, onChange, topicKey }: TableRealtimeOptions): void {
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });

  const tables = typeof table === 'string' ? table : table.join(',');
  const key = topicKey ?? (filter ? `${tables}:${filter}` : tables);

  useEffect(() => {
    if (!enabled) return;
    const env = getStoreEnvironment();
    const trace = env.trace;
    trace?.('realtime:subscribe:start', tables);
    const supabase = env.supabase;
    let channel = supabase.channel(`rt:${key}:${++subscriptionSeq}`);
    for (const name of tables.split(',')) {
      channel = channel.on(
        'postgres_changes',
        filter ? { event: '*', schema: 'public', table: name, filter } : { event: '*', schema: 'public', table: name },
        (payload) => cb.current(payload as GroupRowPayload),
      );
      if (filter && allDeletes) {
        channel = channel.on('postgres_changes', { event: 'DELETE', schema: 'public', table: name }, (payload) => cb.current(payload as GroupRowPayload));
      }
    }
    channel.subscribe((status) => trace?.('realtime:subscribe:status', `${tables} ${status}`));

    return () => {
      trace?.('realtime:teardown:start', tables);
      void Promise.resolve(supabase.removeChannel(channel)).then(() => trace?.('realtime:teardown:done', tables));
    };
  }, [tables, filter, allDeletes, key, enabled]);
}

/**
 * Subscribe to realtime row changes on a group-scoped table, filtered
 * server-side by `group_id`. Inert until `groupId` is set.
 *
 * Note: group-filtered DELETE events require the table to have
 * `replica identity full` so the old row still carries `group_id`.
 */
export function useGroupTableRealtime({ table, groupId, enabled = true, onChange }: GroupTableRealtimeOptions): void {
  useTableRealtime({
    table,
    filter: groupId ? `group_id=eq.${groupId}` : undefined,
    enabled: enabled && !!groupId,
    onChange,
    topicKey: `${table}:${groupId}`,
  });
}

export interface GroupTableRefetchOptions {
  table: string;
  groupId: string | null | undefined;
  enabled?: boolean;
  /** Called (debounced) whenever a group row on `table` changes. */
  refetch: () => void;
  /** Coalesce bursts of events into one refetch. Defaults to 350ms. */
  debounceMs?: number;
}

/**
 * Convenience wrapper over `useGroupTableRealtime` for screens that already
 * have a single fetch function: on any group row change, schedule a debounced
 * refetch.
 *
 * Refetching (vs. fine-grained id reconciliation) keeps the screen's existing
 * filters and derived data correct, and reuses the fetch's own cache write so
 * the offline cache stays fresh. The latest `refetch` is kept in a ref, so a
 * fresh closure each render neither resubscribes nor leaks a stale fetch. The
 * debounce timer is cleared on unmount.
 */
export function useGroupTableRefetch({
  table,
  groupId,
  enabled = true,
  refetch,
  debounceMs = 350,
}: GroupTableRefetchOptions): void {
  const refetchRef = useRef(refetch);
  useEffect(() => {
    refetchRef.current = refetch;
  });

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      refetchRef.current();
    }, debounceMs);
  }, [debounceMs]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  useGroupTableRealtime({ table, groupId, enabled, onChange: schedule });
}
