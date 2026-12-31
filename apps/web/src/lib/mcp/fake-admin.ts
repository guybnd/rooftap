import type { createAdminClient } from "@/lib/supabase/admin";

// A tiny in-memory stand-in for the admin client, for the tool and Assistant
// tests: filters narrow the rows, update patches the matching rows, insert
// and upsert write them (a second row with an id is refused, as the primary
// key does), and order, range and limit pick what comes back.

type Row = Record<string, unknown>;

/** One `col.op.value` part of an or() filter (only eq, gte, is and cs are used). */
function orPart(r: Row, part: string): boolean {
  const [k, op, ...rest] = part.split(".");
  const v = rest.join(".");
  if (op === "gte") return r[k] != null && String(r[k]) >= v;
  if (op === "is" && v === "null") return r[k] == null;
  if (op === "cs") return Array.isArray(r[k]) && v.slice(1, -1).split(",").every((x) => (r[k] as unknown[]).includes(x));
  if (op !== "eq") throw new Error(`fake admin: no or() op ${op}`);
  return String(r[k] ?? (v === "false" ? false : null)) === v;
}

/** A column, or a path into a jsonb one ("proposal->turn->>started"). */
function read(r: Row, key: string): unknown {
  return key.split(/->>?/).reduce<unknown>((at, k) => (at as Row | null | undefined)?.[k], r);
}

export function fakeAdmin(tables: Record<string, Row[]>) {
  let made = 0;
  function builder(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    const orders: { key: string; ascending: boolean }[] = [];
    let op:
      | { kind: "select" }
      | { kind: "update"; patch: Row }
      | { kind: "insert"; row: Row | Row[] }
      | { kind: "upsert"; row: Row | Row[]; keys: string[] }
      | { kind: "delete" } = { kind: "select" };
    let limit = Infinity;
    let from = 0;
    let returning = false;
    const all = () => (tables[table] ??= []);
    const rows = () => {
      const kept = all().filter((r) => filters.every((f) => f(r)));
      for (const { key, ascending } of [...orders].reverse()) {
        const at = (r: Row) => (typeof r[key] === "number" ? (r[key] as number) : String(r[key] ?? ""));
        kept.sort((x, y) => (at(x) < at(y) ? -1 : at(x) > at(y) ? 1 : 0) * (ascending ? 1 : -1));
      }
      return kept.slice(from, from + limit);
    };
    const run = (): { data: Row[] | null; error: { message: string; code?: string } | null } => {
      if (op.kind === "select") return { data: rows(), error: null };
      let changed: Row[] = [];
      if (op.kind === "insert" || op.kind === "upsert") {
        const keys = op.kind === "upsert" ? op.keys : null;
        for (const given of Array.isArray(op.row) ? op.row : [op.row]) {
          const same = keys && all().find((r) => keys.every((k) => r[k] === given[k]));
          if (same) changed.push(Object.assign(same, given));
          else {
            if (given.id != null && all().some((r) => r.id === given.id)) return { data: null, error: { message: "duplicate key value", code: "23505" } };
            // Only a caller that reads the row back needs the database's defaults.
            const row = returning ? { id: `made-${++made}`, created_at: new Date().toISOString(), deleted: false, ...given } : given;
            all().push(row);
            changed.push(row);
          }
        }
      } else {
        changed = rows();
        if (op.kind === "delete") tables[table] = all().filter((r) => !changed.includes(r));
        else for (const r of changed) Object.assign(r, op.patch);
      }
      return { data: returning ? changed : null, error: null };
    };
    const one = () => {
      const { data, error } = run();
      return Promise.resolve({ data: data?.[0] ? { ...data[0] } : null, error });
    };
    const b = {
      select: () => ((returning = true), b),
      eq: (k: string, v: unknown) => (
        filters.push((r) => {
          const at = read(r, k);
          return Array.isArray(at) && v === "{}" ? at.length === 0 : (at ?? (v === false ? false : null)) === v;
        }),
        b
      ),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), b),
      is: (k: string, v: null) => (filters.push((r) => (r[k] ?? null) === v), b),
      in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), b),
      gt: (k: string, v: string) => (filters.push((r) => String(r[k]) > v), b),
      gte: (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), b),
      lte: (k: string, v: string) => (filters.push((r) => String(r[k]) <= v), b),
      lt: (k: string, v: string) => (filters.push((r) => String(r[k]) < v), b),
      // Only a prefix ("abc%"), which is all the app asks for.
      like: (k: string, v: string) => (filters.push((r) => String(r[k]).startsWith(v.replace(/%$/, ""))), b),
      ilike: (k: string, v: string) => {
        // PostgREST reads * and % as any text and _ as any one character; a backslash escapes the last two.
        const source = v.replace(/\\([%_\\])|[*%]|_|[.+?^${}()|[\]\\]/g, (m, kept?: string) =>
          kept ? `\\${kept}` : m === "*" || m === "%" ? "[\\s\\S]*" : m === "_" ? "[\\s\\S]" : `\\${m}`,
        );
        const pattern = new RegExp(`^${source}$`, "i");
        filters.push((r) => pattern.test(String(r[k])));
        return b;
      },
      or: (expr: string) => (filters.push((r) => expr.split(",").some((part) => orPart(r, part))), b),
      not: (k: string, o: string, v: string | null) => {
        if (o === "is") filters.push((r) => r[k] != null);
        else {
          const wanted = String(v).slice(1, -1).split(",");
          if (o === "cs") filters.push((r) => !wanted.every((w) => ((r[k] as string[] | null) ?? []).includes(w)));
          else if (o === "in") filters.push((r) => !wanted.includes(String(r[k])));
          else throw new Error(`fake admin: no not() op ${o}`);
        }
        return b;
      },
      order: (key: string, { ascending = true }: { ascending?: boolean } = {}) => {
        // By id is only the reads' tie-break: rows stay as the test lists them.
        if (key !== "id") orders.push({ key, ascending });
        return b;
      },
      limit: (n: number) => ((limit = n), b),
      range: (first: number, last: number) => ((from = first), (limit = last - first + 1), b),
      maybeSingle: one,
      single: one,
      update: (patch: Row) => ((op = { kind: "update", patch }), b),
      insert: (row: Row | Row[]) => ((op = { kind: "insert", row }), b),
      upsert: (row: Row | Row[], { onConflict = "id" }: { onConflict?: string } = {}) => ((op = { kind: "upsert", row, keys: onConflict.split(",") }), b),
      delete: () => ((op = { kind: "delete" }), b),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return b;
  }
  return {
    from: builder,
    rpc: () => Promise.resolve({ data: null, error: null }),
  } as unknown as ReturnType<typeof createAdminClient>;
}
