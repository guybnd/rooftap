// An in-memory household_tasks for tests of code that writes to-dos straight
// to the server: enough of the query builder to filter, sort, insert, update
// and delete, with the rows left to look at.
import type { SupabaseClient } from '@supabase/supabase-js';

export type FakeTask = Record<string, unknown> & { id: string; template_key: string | null; due_date: string | null; done: boolean; deleted: boolean; assigned_to: string | null; title: string };

export function fakeHouseholdTasks(seed: Partial<FakeTask>[] = []) {
  let n = 0;
  let clock = 0;
  const stamp = () => `2026-01-01T00:00:${String(clock++).padStart(2, '0')}Z`;
  const make = (row: Partial<FakeTask>): FakeTask =>
    ({ id: `t${++n}`, group_id: 'g', title: '', due_date: null, done: false, deleted: false, assigned_to: null, assignees: null, notes: null, template_key: null, updated_at: stamp(), ...row }) as FakeTask;
  const rows: FakeTask[] = seed.map(make);
  const state = { failing: false };

  const from = () => {
    const tests: ((r: FakeTask) => boolean)[] = [];
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Partial<FakeTask> = {};
    const sorts: { col: string; dir: number }[] = [];
    let max = Infinity;
    const run = (): { data: FakeTask[] | null; error: Error | null } => {
      if (state.failing) return { data: null, error: new Error('refused') };
      if (op === 'insert') {
        const row = make(payload);
        rows.push(row);
        return { data: [{ ...row }], error: null };
      }
      const hit = rows.filter((r) => tests.every((t) => t(r)));
      if (op === 'update') for (const r of hit) Object.assign(r, payload, { updated_at: stamp() });
      if (op === 'delete') for (const r of hit) rows.splice(rows.indexOf(r), 1);
      const by = (a: FakeTask, b: FakeTask) => {
        for (const { col, dir } of sorts) if (a[col] !== b[col]) return String(a[col]) < String(b[col]) ? -dir : dir;
        return 0;
      };
      return { data: [...hit].sort(by).slice(0, max).map((r) => ({ ...r })), error: null };
    };
    const chain = {
      select: () => chain,
      insert: (p: Partial<FakeTask>) => ((op = 'insert'), (payload = p), chain),
      update: (p: Partial<FakeTask>) => ((op = 'update'), (payload = p), chain),
      delete: () => ((op = 'delete'), chain),
      eq: (col: string, v: unknown) => (tests.push((r) => r[col] === v), chain),
      lt: (col: string, v: string) => (tests.push((r) => r[col] != null && String(r[col]) < v), chain),
      in: (col: string, vs: unknown[]) => (tests.push((r) => vs.includes(r[col])), chain),
      like: (col: string, p: string) => (tests.push((r) => String(r[col] ?? '').startsWith(p.replace(/%$/, ''))), chain),
      order: (col: string, o?: { ascending?: boolean }) => (sorts.push({ col, dir: o?.ascending === false ? -1 : 1 }), chain),
      limit: (n: number) => ((max = n), chain),
      maybeSingle: async () => {
        const { data, error } = run();
        return data && data.length > 1 ? { data: null, error: new Error('more than one row') } : { data: data?.[0] ?? null, error };
      },
      single: async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      then: (resolve: (v: unknown) => void) => resolve(run()),
    };
    return chain;
  };
  return { client: { from } as unknown as SupabaseClient, rows, state };
}
