// A read that can pass 1000 rows must come back whole. The API cuts every
// answer at 1000 without saying so, so the fake server here does too.
import { describe, expect, it } from 'vitest';
import { fakeCappedServer } from './fake-capped-server';
import { READ_PAGE_ROWS, readAllRows as coreRead } from './read-all-rows';
// The Edge Functions' copy (they can't import core): the same tests hold it to this one.
import { readAllRows as denoRead } from '../../../../supabase/functions/_shared/read-all-rows';

interface Pay {
  id: string;
  group_id: string;
  at: string;
}
const id = (n: number) => String(n).padStart(6, '0');
/** `n` rows, five to one instant, so a page can end in the middle of a tie. */
const seed = (n: number, group = 'g') =>
  Array.from({ length: n }, (_, i): Pay => ({ id: id((i * 7919) % n) + group, group_id: group, at: new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 5) * 3_600_000).toISOString() }));

describe.each([
  ['core', coreRead],
  ['Edge Functions', denoRead],
] as const)('readAllRows (%s)', (_name, readAllRows) => {
  it('reads past the 1000 the API answers with, each row once', async () => {
    const { client } = fakeCappedServer({ pay: [...seed(2345), ...seed(50, 'other')] });
    const { data, error } = await readAllRows<Pay>(() => client.from('pay').select('*').eq('group_id', 'g'));
    expect(error).toBeNull();
    expect(data).toHaveLength(2345);
    expect(new Set(data!.map((r) => r.id)).size).toBe(2345);
    expect(data!.every((r) => r.group_id === 'g')).toBe(true);
  });

  it.each([true, false])('keeps the order asked for over ties at a page edge (descending %s)', async (descending) => {
    const { client } = fakeCappedServer({ pay: seed(2503) }, { maxRows: 1000 });
    const { data } = await readAllRows<Pay>(() => client.from('pay').select('*'), { by: 'at', descending });
    expect(data).toHaveLength(2503);
    const times = data!.map((r) => r.at);
    expect(times).toEqual([...times].sort((a, b) => (descending ? (a < b ? 1 : -1) : a < b ? -1 : 1) * Number(a !== b)));
  });

  it('asks once when the list fits in one answer', async () => {
    const { client, reads } = fakeCappedServer({ pay: seed(999) });
    await readAllRows(() => client.from('pay').select('*'));
    expect(reads).toHaveLength(1);
  });

  it('stops at `max`, the newest first', async () => {
    const { client, reads } = fakeCappedServer({ pay: seed(3000) });
    const { data } = await readAllRows<Pay>(() => client.from('pay').select('*'), { by: 'at', descending: true, max: 1200 });
    expect(data).toHaveLength(1200);
    expect(reads.map((r) => r.rows)).toEqual([READ_PAGE_ROWS, 200]);
  });

  it('skips no row when one already read goes away between two pages', async () => {
    const tables = { pay: seed(1500) };
    const { client } = fakeCappedServer(tables, {
      // The first page is out: ten of its rows are deleted before the second is asked for.
      onRead: (_t, rows) => {
        if (rows.length === 1000) tables.pay.splice(0, tables.pay.length, ...tables.pay.filter((r) => r.id > id(9) + 'g'));
      },
    });
    const { data } = await readAllRows<Pay>(() => client.from('pay').select('*'));
    expect(data).toHaveLength(1500);
  });

  it('hands back the error, not half a list, when a later page fails', async () => {
    const { client } = fakeCappedServer({ pay: seed(1500) });
    let asked = 0;
    const res = await readAllRows(() => {
      const q = client.from('pay').select('*');
      if (++asked === 2) q.limit = () => Promise.resolve({ data: null, error: { message: 'Failed to fetch' } });
      return q;
    });
    expect(res).toEqual({ data: null, error: { message: 'Failed to fetch' } });
  });
});
