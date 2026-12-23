import type { createAdminClient } from "@/lib/supabase/admin";

// A tiny in-memory stand-in for the admin client, for the tool tests: the
// filters tool-data.ts uses narrow the rows, update patches the matching
// rows, insert appends. Enough to drive the handlers, privacy rules included.

type Row = Record<string, unknown>;

/** One `col.op.value` part of an or() filter (only eq is used). */
function orPart(r: Row, part: string): boolean {
  const [k, op, ...rest] = part.split(".");
  const v = rest.join(".");
  if (op !== "eq") throw new Error(`fake admin: no or() op ${op}`);
  return String(r[k] ?? (v === "false" ? false : null)) === v;
}

export function fakeAdmin(tables: Record<string, Row[]>) {
  function builder(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let op: { kind: "select" } | { kind: "update"; patch: Row } | { kind: "insert"; row: Row | Row[] } | { kind: "delete" } = { kind: "select" };
    let limit = Infinity;
    let offset = 0;
    const rows = () => (tables[table] ??= []).filter((r) => filters.every((f) => f(r))).slice(offset, offset + limit);
    // select() after a write asks for the rows it touched.
    let returning = false;
    const b = {
      select: () => ((returning = op.kind !== "select"), b),
      is: (k: string, v: null) => (filters.push((r) => (r[k] ?? null) === v), b),
      eq: (k: string, v: unknown) => (
        filters.push((r) =>
          Array.isArray(r[k]) && v === "{}" ? (r[k] as unknown[]).length === 0 : (r[k] ?? (v === false ? false : null)) === v,
        ),
        b
      ),
      in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), b),
      gte: (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), b),
      lte: (k: string, v: string) => (filters.push((r) => String(r[k]) <= v), b),
      gt: (k: string, v: string) => (filters.push((r) => String(r[k]) > v), b),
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
      not: (k: string, o: string, v: string) => {
        if (o !== "cs") throw new Error(`fake admin: no not() op ${o}`);
        const wanted = v.slice(1, -1).split(",");
        filters.push((r) => !wanted.every((w) => ((r[k] as string[] | null) ?? []).includes(w)));
        return b;
      },
      order: () => b,
      range: (from: number, to: number) => ((offset = from), (limit = to - from + 1), b),
      limit: (n: number) => ((limit = n), b),
      maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
      update: (patch: Row) => ((op = { kind: "update", patch }), b),
      insert: (row: Row | Row[]) => ((op = { kind: "insert", row }), b),
      delete: () => ((op = { kind: "delete" }), b),
      then: (resolve: (v: { data: Row[] | null; error: null }) => unknown) => {
        if (op.kind === "insert") (tables[table] ??= []).push(...(Array.isArray(op.row) ? op.row : [op.row]));
        if (op.kind === "delete") {
          const gone = new Set(rows());
          tables[table] = (tables[table] ?? []).filter((r) => !gone.has(r));
        }
        const touched = op.kind === "update" ? rows() : [];
        if (op.kind === "update") for (const r of touched) Object.assign(r, op.patch);
        return Promise.resolve({ data: op.kind === "select" ? rows() : returning ? touched : null, error: null }).then(resolve);
      },
    };
    return b;
  }
  return { from: builder } as unknown as ReturnType<typeof createAdminClient>;
}
