import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyReceiptLearning, receiptLineItem, sessionTotalSource, syncTripLine, uploadReceipt } from './grocery-sessions';
import type { DocumentUploadInput } from '../documents/documents';
import { ALL_MODULE_IDS, type ModuleId } from '../../modules';
import { resetModulesStore, setModuleRows } from '../../modules-store';
import type { GroceryItem, GrocerySession } from '../../types';

function makeFakeSupabase(uploadError: { message: string } | null = null) {
  const storageUpload = vi.fn(() => Promise.resolve({ data: { path: 'x' }, error: uploadError }));
  return {
    storage: { from: vi.fn(() => ({ upload: storageUpload })) },
    __storageUpload: storageUpload,
  };
}

const fakeInput: DocumentUploadInput = {
  body: new Blob(['hello'], { type: 'image/jpeg' }),
  filename: 'receipt.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 5,
};

describe('uploadReceipt', () => {
  it('takes a platform-neutral DocumentUploadInput (no File) and uploads with contentType', async () => {
    const supabase = makeFakeSupabase();
    const result = await uploadReceipt(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase as any,
      'group-1',
      '2026-08-04',
      fakeInput
    );
    expect(result).toEqual({ path: expect.stringContaining('group-1/grocery-receipts/2026-08-04-'), name: 'receipt.jpg' });
    expect(supabase.__storageUpload).toHaveBeenCalledWith(
      expect.stringContaining('.jpg'),
      fakeInput.body,
      { upsert: true, contentType: 'image/jpeg' }
    );
  });

  it('falls back to a jpg extension when the filename has none', async () => {
    const supabase = makeFakeSupabase();
    const result = await uploadReceipt(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase as any,
      'group-1',
      '2026-08-04',
      { ...fakeInput, filename: 'receipt' }
    );
    expect(result?.path.endsWith('.jpg')).toBe(true);
  });

  it('returns null and does not throw when the storage upload fails', async () => {
    const supabase = makeFakeSupabase({ message: 'network blip' });
    const result = await uploadReceipt(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase as any,
      'group-1',
      '2026-08-04',
      fakeInput
    );
    expect(result).toBeNull();
  });
});

// ── syncTripLine: the Groceries -> Costs write (costs.from-groceries) ──────────

const session: GrocerySession = {
  id: 'sess-1',
  group_id: 'group-1',
  session_date: '2026-10-18',
  summed_total_cents: 0,
  override_total_cents: null,
  receipt_total_cents: null,
  retailer: null,
  receipt_path: null,
  receipt_name: null,
  tracking: 'on',
  cost_item_id: null,
  closed_at: null,
  created_by: 'user-1',
  created_at: '2026-10-18T00:00:00.000Z',
  updated_at: '2026-10-18T00:00:00.000Z',
};

/** A chainable Supabase stand-in that keeps the session and records every write by table. */
function makeSessionSupabase(over: Partial<GrocerySession> = {}) {
  let stored: GrocerySession = { ...session, summed_total_cents: 1250, ...over };
  const writes: { table: string; op: string; payload?: unknown }[] = [];
  const from = (table: string) => {
    let op = 'select';
    let payload: unknown;
    const result = () => {
      if (table === 'cost_items' && op === 'insert') return { data: { id: 'cost-new' }, error: null };
      if (table === 'grocery_sessions' && op === 'update') stored = { ...stored, ...(payload as object) };
      if (table === 'grocery_sessions') return { data: stored, error: null };
      return { data: null, error: null };
    };
    const write = (nextOp: string) => (p?: unknown) => {
      op = nextOp;
      payload = p;
      writes.push({ table, op, payload: p });
      return builder;
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const builder: any = {
      select: () => builder,
      insert: write('insert'),
      update: write('update'),
      delete: write('delete'),
      eq: () => builder,
      in: () => builder,
      single: () => Promise.resolve(result()),
      maybeSingle: () => Promise.resolve(result()),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result()).then(res, rej),
    };
    return builder;
  };
  return {
    writes,
    stored: () => stored,
    change: (patch: Partial<GrocerySession>) => { stored = { ...stored, ...patch }; },
    client: { auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) }, from },
  };
}

function allOnBut(off: ModuleId | null) {
  return ALL_MODULE_IDS.map((module_id) => ({
    group_id: 'group-1',
    module_id,
    enabled: module_id !== off,
    updated_by: null,
    updated_at: '2026-10-18T00:00:00.000Z',
  }));
}

describe('syncTripLine', () => {
  afterEach(() => resetModulesStore());

  it.each([
    { writeCostLine: true, costWrites: 1, link: 'cost-new' },
    { writeCostLine: false, costWrites: 0, link: null },
  ])('writeCostLine=$writeCostLine -> $costWrites cost line write(s)', async ({ writeCostLine, costWrites, link }) => {
    const { client, writes, stored } = makeSessionSupabase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { session: updated, saved } = await syncTripLine(client as any, stored(), 'group-1', writeCostLine);
    expect(writes.filter((w) => w.table === 'cost_items')).toHaveLength(costWrites);
    expect(writes.filter((w) => w.table === 'cost_documents')).toHaveLength(0);
    // The trip's own total is kept either way; only the link depends on Costs.
    expect(updated).toMatchObject({ summed_total_cents: 1250, cost_item_id: link });
    expect(saved).toBe(true);
  });

  it('writes the line again when the total changed while it was written', async () => {
    const fake = makeSessionSupabase({ cost_item_id: 'cost-old' });
    const from = fake.client.from;
    let changed = false;
    fake.client.from = (table: string) => {
      if (table === 'cost_items' && !changed) {
        changed = true;
        fake.change({ summed_total_cents: 2000 });
      }
      return from(table);
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await syncTripLine(fake.client as any, { ...session, summed_total_cents: 1250, cost_item_id: 'cost-old' }, 'group-1', true);
    expect(fake.writes.filter((w) => w.table === 'cost_items').map((w) => (w.payload as { amount: number }).amount)).toEqual([1250, 2000]);
  });

  // A server from before the narrower rule still allows one grocery cost a day.
  it.each([
    { by: 'the other phone', linked_section: 'groceries', link: 'cost-there', updates: 1 },
    { by: 'a person', linked_section: null, link: null, updates: 0 },
  ])('the day already has a line, made by $by', async ({ linked_section, link, updates }) => {
    const fake = makeSessionSupabase();
    const from = fake.client.from;
    fake.client.from = (table: string) => {
      const builder = from(table);
      if (table !== 'cost_items') return builder;
      const { insert } = builder;
      let found = true;
      builder.insert = (p: unknown) => {
        insert(p);
        builder.single = () => Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key' } });
        return builder;
      };
      builder.eq = (column: string, value: unknown) => {
        if (column === 'linked_section' && value !== linked_section) found = false;
        return builder;
      };
      builder.maybeSingle = () => Promise.resolve({ data: found ? { id: 'cost-there' } : null, error: null });
      return builder;
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { session: after, saved } = await syncTripLine(fake.client as any, fake.stored(), 'group-1', true);
    expect(fake.writes.filter((w) => w.table === 'cost_items' && w.op === 'update')).toHaveLength(updates);
    expect({ link: after.cost_item_id, saved }).toEqual({ link, saved: link !== null });
  });

  // Costs off never adds a line, but one the trip already has stays right, so
  // Costs is correct when it comes back.
  it('keeps an existing cost line in sync while Costs is off', async () => {
    const { client, writes } = makeSessionSupabase({ cost_item_id: 'cost-old', summed_total_cents: 4000 });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await syncTripLine(client as any, { ...session, summed_total_cents: 4000, cost_item_id: 'cost-old' }, 'group-1', false);
    const costWrites = writes.filter((w) => w.table === 'cost_items');
    expect(costWrites.map((w) => w.op)).toEqual(['update']);
    expect((costWrites[0].payload as Record<string, unknown>).amount).toBe(4000);
    expect(writes.filter((w) => w.table === 'grocery_sessions')).toEqual([]);
  });

  it('removes an existing cost line at $0 while Costs is off', async () => {
    const { client, writes } = makeSessionSupabase({ cost_item_id: 'cost-old', summed_total_cents: 0 });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await syncTripLine(client as any, { ...session, cost_item_id: 'cost-old' }, 'group-1', false);
    expect(writes.filter((w) => w.table === 'cost_items').map((w) => w.op)).toEqual(['delete']);
    const sessionPatch = writes.find((w) => w.table === 'grocery_sessions' && w.op === 'update')?.payload as Record<string, unknown>;
    expect(sessionPatch.cost_item_id).toBeNull();
  });

  it('adds no line while Costs is off when another member unlinked it', async () => {
    const { client, writes } = makeSessionSupabase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await syncTripLine(client as any, { ...session, summed_total_cents: 4000, cost_item_id: 'cost-old' }, 'group-1', false);
    expect(writes.filter((w) => w.table === 'cost_items')).toHaveLength(0);
  });

  // Callers that don't pass the flag (capture flows) follow the household's switches.
  it.each([null, ...ALL_MODULE_IDS])('defaults to the household switches: %s off', async (off) => {
    setModuleRows(allOnBut(off as ModuleId | null));
    const { client, writes } = makeSessionSupabase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await syncTripLine(client as any, { ...session, summed_total_cents: 1250 }, 'group-1');
    const expected = off === 'costs' || off === 'groceries' ? 0 : 1;
    expect(writes.filter((w) => w.table === 'cost_items')).toHaveLength(expected);
  });

  it('writes the cost line before the switches have loaded (unknown = every module on)', async () => {
    const { client, writes } = makeSessionSupabase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await syncTripLine(client as any, { ...session, summed_total_cents: 1250 }, 'group-1');
    expect(writes.filter((w) => w.table === 'cost_items')).toHaveLength(1);
  });
});

describe('sessionTotalSource', () => {
  const s = (over: Partial<GrocerySession>) => ({ override_total_cents: null, receipt_total_cents: null, ...over }) as GrocerySession;
  it('prefers a manual total, then the receipt, else the estimate', () => {
    expect(sessionTotalSource(s({ override_total_cents: 100, receipt_total_cents: 90 }))).toBe('manual total');
    expect(sessionTotalSource(s({ receipt_total_cents: 90 }))).toBe('from receipt');
    expect(sessionTotalSource(s({}))).toBe('estimated');
  });
});

describe('receipt lines and list items', () => {
  const row = (name: string) => ({ id: name, name, deleted: false }) as GroceryItem;
  const list = (...names: string[]) => names.map(row);

  it.each([
    ['Shampoo', 'Ham'], ['WW Full Cream Milk 3L', 'Cream'], ['Milk Chocolate 180g', 'Milk'], ['Eggplant', 'Egg'],
    ['Watermelon', 'Water'], ['Bega Peanut Butter 375g', 'Butter'], ['Licorice', 'Rice'],
  ])('%s is not %s', (line, name) => {
    expect(receiptLineItem(line, list(name))).toBeNull();
  });

  it.each([
    ['WW Full Cream Milk 3L', 'Milk'], ['FREE RANGE EGGS 12PK 700G', 'Egg'], ['Bega Peanut Butter 375g', 'Peanut butter'],
    ['Bananas x 6', 'banana'], ['Bread', 'Bread'],
  ])('%s is %s', (line, name) => {
    expect(receiptLineItem(line, list('Ham', name))?.name).toBe(name);
  });

  it('learns a price only for the item a line is, under the item\'s own name', async () => {
    const writes: { table: string; payload: unknown }[] = [];
    const client = {
      from: (table: string) => ({
        upsert: (payload: unknown) => { writes.push({ table, payload }); return Promise.resolve({ error: null }); },
        update: (payload: unknown) => { writes.push({ table, payload }); return { eq: () => Promise.resolve({ error: null }) }; },
      }),
    };
    await applyReceiptLearning(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      client as any,
      'g',
      { line_items: [{ name: 'WW FULL CREAM MILK 3L', unit_price: 4.5 }, { name: 'SHAMPOO 400ML', unit_price: 12 }] },
      list('Cream', 'Milk', 'Ham'),
    );
    expect(writes).toEqual([
      { table: 'grocery_item_library', payload: { group_id: 'g', item_name: 'Milk', typical_price_cents: 450 } },
      { table: 'grocery_items', payload: { price_cents: 450, last_price: 450 } },
    ]);
  });
});
