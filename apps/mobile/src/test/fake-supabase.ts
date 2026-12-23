// A Supabase client for screen tests that serves fixed rows per table. Every
// query builder method chains, and awaiting the query gives the table's rows
// (filters are ignored: a test's rows are already the household's). An upsert
// or an update by id is kept and answered with the saved row, other writes resolve with no error. Realtime channels never deliver.

export type Tables = Record<string, readonly Record<string, unknown>[]>;

const channel: Record<string, unknown> = new Proxy(
  {},
  {
    get: (_t, key) => {
      if (key === 'then') return undefined;
      if (key === 'subscribe') return (cb?: (status: string) => void) => (cb?.('SUBSCRIBED'), channel);
      if (key === 'unsubscribe') return async () => 'ok';
      return () => channel;
    },
  },
);

type Row = Record<string, unknown>;

interface Writes {
  upsert: (row: Row | Row[]) => unknown;
  update: (patch: Row) => unknown;
}

function builder(rows: readonly Row[], writes?: Writes): unknown {
  const result = { data: rows.map((r) => ({ ...r })), error: null, count: rows.length, status: 200 };
  const self: unknown = new Proxy(function () {}, {
    get: (_t, key) => {
      if (key === 'then') return (resolve: (v: unknown) => void, reject?: (e: unknown) => void) => Promise.resolve(result).then(resolve, reject);
      if (writes && (key === 'upsert' || key === 'update')) return writes[key];
      if (key === 'single' || key === 'maybeSingle') return () => builderOne(rows[0] ?? null);
      return () => self;
    },
  });
  return self;
}

function builderOne(row: Record<string, unknown> | null): unknown {
  const result = { data: row ? { ...row } : null, error: null, status: 200 };
  return { then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) => Promise.resolve(result).then(resolve, reject) };
}

export function fakeSupabase(tables: Tables) {
  const written = tables as Record<string, Row[]>;
  const upsert = (table: string) => (row: Row | Row[]) => {
    const at = new Date().toISOString();
    const saved = [row].flat().map((r): Row => {
      const old = written[table]?.find((o) => o.id === r.id);
      return { ...old, ...r, created_at: old?.created_at ?? at, updated_at: at };
    });
    const ids = new Set(saved.map((r) => r.id));
    written[table] = [...(written[table] ?? []).filter((r) => !ids.has(r.id)), ...saved];
    return builder(saved);
  };
  const update = (table: string) => (patch: Row) => {
    const tests: ((row: Row) => boolean)[] = [];
    const run = () => {
      const row = written[table]?.find((r) => tests.every((test) => test(r)));
      return row ? upsert(table)({ ...patch, id: row.id }) : builder([]);
    };
    const query = {
      eq: (field: string, value: unknown) => (tests.push((r) => r[field] === value), query),
      select: run,
      then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) => (run() as Promise<unknown>).then(resolve, reject),
    };
    return query;
  };
  return {
    from: (table: string) => builder(tables[table] ?? [], { upsert: upsert(table), update: update(table) }),
    rpc: () => builder([]),
    channel: () => channel,
    removeChannel: async () => 'ok',
    removeAllChannels: async () => [],
    getChannels: () => [],
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null, error: null }) }) },
    functions: { invoke: async () => ({ data: null, error: null }) },
  };
}
