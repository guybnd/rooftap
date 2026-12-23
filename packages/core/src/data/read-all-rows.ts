// One paged read for every list that can outgrow one answer.
//
// The API returns at most 1000 rows a request (Supabase's `max_rows`) and says
// nothing when it cuts: `.limit(8000)` still answers with 1000. A plain read
// of a table that grows therefore loses rows without a word, so such reads go
// through readAllRows (long-reads.test.ts in apps/web fails the ones that don't).

/** The most rows the API hands back at once (supabase/config.toml `max_rows`, also the hosted default). */
export const READ_PAGE_ROWS = 1000;

/** The part of a Supabase query readAllRows adds to: a fresh `from().select()` with its filters. */
export interface PagedQuery {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  order: (...args: any[]) => any;
  limit: (...args: any[]) => any;
  gt: (...args: any[]) => any;
  or: (...args: any[]) => any;
  /* eslint-enable @typescript-eslint/no-explicit-any */
}

export interface ReadAllOptions {
  /** The column to order by, before the key. It is never null and is among the selected columns. Default: the key alone. */
  by?: string;
  /** For a table with no `id`: the column that, with `by`, tells the matched rows apart. */
  key?: string;
  descending?: boolean;
  /** Stop after this many rows. Default: every row. */
  max?: number;
}

export interface ReadAllResult<T> {
  data: T[] | null;
  error: { message: string; code?: string } | null;
}

/**
 * Every row `query` matches, however many there are. `query` builds the
 * request anew for each page and must select the key (`id`).
 *
 * Each page starts after the last row of the one before (its `by` value, then
 * its key), not at a row number: a row that is added, deleted or filtered out
 * while the pages load can't push another row out of the read. A failed page
 * fails the whole read, so a caller never takes half a list for all of it.
 * A row whose `by` moves on between two pages (`updated_at`) comes twice, the
 * newer copy last.
 */
export async function readAllRows<T>(query: () => PagedQuery, options: ReadAllOptions = {}): Promise<ReadAllResult<T>> {
  const { key = 'id', by = key, descending = false, max = Infinity } = options;
  const byKey = by === key;
  const rows: T[] = [];
  let after: Record<string, unknown> | null = null;
  while (rows.length < max) {
    const size = Math.min(READ_PAGE_ROWS, max - rows.length);
    let page = query();
    if (after && byKey) page = page.gt(key, after[key]);
    else if (after) {
      const edge = JSON.stringify(String(after[by]));
      page = page.or(`${by}.${descending ? 'lt' : 'gt'}.${edge},and(${by}.eq.${edge},${key}.gt.${JSON.stringify(String(after[key]))})`);
    }
    if (!byKey) page = page.order(by, { ascending: !descending });
    // Pages wait for each other: each one starts where the last one ended.
    // eslint-disable-next-line no-await-in-loop
    const { data, error } = (await page.order(key, { ascending: true }).limit(size)) as ReadAllResult<T>;
    if (error) return { data: null, error };
    const got = data ?? [];
    rows.push(...got);
    if (got.length < size) break;
    after = got[got.length - 1] as Record<string, unknown>;
  }
  return { data: rows, error: null };
}
