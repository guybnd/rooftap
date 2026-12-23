// For tests: a Supabase stand-in that answers a read the way the real API
// does, with at most `maxRows` rows and no word about the rest, whatever
// `.limit()` asks for. Rows live in `tables`; upserts, updates, inserts and
// deletes land there. Enough of the query builder for the reads that page.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
type Test = (r: Row) => boolean;

/** Splits "a,and(b,c)" at its top-level commas; quoted text keeps its commas. */
function parts(expr: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let from = 0;
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (c === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(expr.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, expr.slice(from)];
}

/** One PostgREST condition: `col.op.value` or `and(...)`. */
function condition(expr: string): Test {
  if (expr.startsWith('and(')) {
    const all = parts(expr.slice(4, -1)).map(condition);
    return (r) => all.every((t) => t(r));
  }
  const [col, op, ...rest] = expr.split('.');
  const value = rest.join('.').replace(/^"(.*)"$/, '$1');
  if (op === 'is') return (r) => (value === 'null' ? r[col] == null : String(r[col]) === value);
  if (op === 'eq') return (r) => String(r[col]) === value;
  if (op === 'gt') return (r) => String(r[col]) > value;
  if (op === 'lt') return (r) => String(r[col]) < value;
  throw new Error(`fake capped server: no op ${op}`);
}

const compare = (a: any, b: any) => (a === b ? 0 : a == null ? 1 : b == null ? -1 : a < b ? -1 : 1);

export function fakeCappedServer(tables: Record<string, Row[]>, { maxRows = 1000, onRead }: { maxRows?: number; onRead?: (table: string, rows: Row[]) => void } = {}) {
  let made = 0;
  /** Every read: its table and how many rows it answered with. */
  const reads: { table: string; rows: number }[] = [];
  function from(table: string) {
    const tests: Test[] = [];
    const orders: { col: string; ascending: boolean }[] = [];
    let limit = Infinity;
    let count = false;
    let write: { kind: 'upsert' | 'insert'; rows: Row[]; onConflict: string[] } | { kind: 'update'; patch: Row } | { kind: 'delete' } | null = null;
    const matching = () => (tables[table] ??= []).filter((r) => tests.every((t) => t(r)));
    const run = () => {
      if (write?.kind === 'update') for (const r of matching()) Object.assign(r, write.patch);
      else if (write?.kind === 'delete') {
        const gone = new Set(matching());
        tables[table] = tables[table].filter((r) => !gone.has(r));
      } else if (write) {
        const { onConflict, rows, kind } = write;
        for (const row of rows) {
          const old = kind === 'upsert' ? (tables[table] ??= []).find((r) => onConflict.every((c) => r[c] === row[c])) : undefined;
          if (old) Object.assign(old, row);
          else (tables[table] ??= []).push({ id: `made-${String(++made).padStart(6, '0')}`, ...row });
        }
      } else {
        const all = matching().sort((a, b) => {
          for (const o of orders) {
            const by = compare(a[o.col], b[o.col]);
            if (by) return o.ascending ? by : -by;
          }
          return 0;
        });
        const data = all.slice(0, Math.min(limit, maxRows)).map((r) => ({ ...r }));
        reads.push({ table, rows: data.length });
        onRead?.(table, data);
        return { data, error: null, count: count ? all.length : null };
      }
      return { data: null, error: null, count: null };
    };
    const where = (t: Test) => (tests.push(t), q);
    const q: any = {
      select: (_columns?: string, options?: { count?: string }) => ((count = !!options?.count), q),
      eq: (c: string, v: unknown) => where((r) => (r[c] ?? (v === false ? false : null)) === v),
      neq: (c: string, v: unknown) => where((r) => r[c] !== v),
      is: (c: string, v: unknown) => where((r) => (r[c] ?? null) === v),
      in: (c: string, vs: unknown[]) => where((r) => vs.includes(r[c])),
      gt: (c: string, v: any) => where((r) => r[c] > v),
      gte: (c: string, v: any) => where((r) => r[c] >= v),
      lt: (c: string, v: any) => where((r) => r[c] < v),
      not: (c: string, _op: string, v: unknown) => where((r) => (r[c] ?? null) !== v),
      or: (expr: string) => {
        const any = parts(expr).map(condition);
        return where((r) => any.some((t) => t(r)));
      },
      order: (col: string, options?: { ascending?: boolean }) => (orders.push({ col, ascending: options?.ascending !== false }), q),
      limit: (n: number) => ((limit = n), q),
      single: () => Promise.resolve(run()).then((res) => ({ ...res, data: res.data?.[0] ?? null })),
      maybeSingle: () => Promise.resolve(run()).then((res) => ({ ...res, data: res.data?.[0] ?? null })),
      upsert: (rows: Row | Row[], options?: { onConflict?: string }) => (
        (write = { kind: 'upsert', rows: [rows].flat(), onConflict: (options?.onConflict ?? 'id').split(',') }), q
      ),
      insert: (rows: Row | Row[]) => ((write = { kind: 'insert', rows: [rows].flat(), onConflict: [] }), q),
      update: (patch: Row) => ((write = { kind: 'update', patch }), q),
      delete: () => ((write = { kind: 'delete' }), q),
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
    };
    return q;
  }
  return { client: { from }, reads, tables };
}
