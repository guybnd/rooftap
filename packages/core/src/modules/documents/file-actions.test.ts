import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Document } from '../../types';

const createOneOffCostItem = vi.fn(async (..._a: unknown[]) => ({ id: 'c1' }));
vi.mock('../costs/cost-items', () => ({ createOneOffCostItem }));
const linkDocument = vi.fn(async (..._a: unknown[]) => ({}));
const unlinkDocument = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('./documents', () => ({ linkDocument, unlinkDocument, documentLinkHref: (l: { entity_type: string }) => `/${l.entity_type}` }));
const session = { id: 's1', tracking: 'on', closed_at: null, receipt_total_cents: null, retailer: 'Coles', summed_total_cents: 500 };
const readTodaySession = vi.fn(async (): Promise<unknown> => session);
const ensureSession = vi.fn(async () => session);
const updateSession = vi.fn(async (_s: unknown, _id: string, patch: object) => ({ ...session, ...patch }));
const syncTripLine = vi.fn(async (..._a: unknown[]) => ({ session, saved: true }));
const syncCostLine = vi.fn(async (..._a: unknown[]) => null);
vi.mock('../groceries/grocery-sessions', () => ({
  readTodaySession,
  ensureSession,
  updateSession,
  syncTripLine,
  syncCostLine,
  applyReceiptLearning: vi.fn(async () => undefined),
  fetchGroceryItemsFromServer: async () => [{ status: 'bought', last_price: 300 }, { status: 'needed', last_price: 900 }],
  isBoughtToday: (i: { status: string }) => i.status === 'bought',
}));

const { addFileAsCost, addFileToTodaysShop, fileActionDoneLine, fileActions, runFileAction, undoFileAction, undoOrder } = await import('./file-actions');

const doc = {
  id: 'd1', group_id: 'g1', title: 'Origin bill', filename: 'origin.pdf', mime_type: 'application/pdf', doc_type: 'invoice', expiry_date: null, private: false, metadata: {},
} as unknown as Document;
const picture = { ...doc, doc_type: 'photo', mime_type: 'image/jpeg' } as Document;
const on = { feature: () => true, listing: true, suggested: new Set<string>(), today: '2026-12-22' };

const update = vi.fn();
const removed = vi.fn();
const stored = { current: null as unknown };
const supabase = {
  from: () => ({
    update: (p: unknown) => (update(p), { eq: async () => ({ error: null }) }),
    delete: () => (removed(), { eq: async () => ({ error: null }) }),
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: stored.current, error: null }) }) }),
  }),
} as never;
const json = vi.fn();
const api = { json } as never;

beforeEach(() => vi.clearAllMocks());

describe('fileActions', () => {
  it('offers a shared picture a cost, a grocery bill and a listing', () => {
    expect(fileActions(picture, on)).toEqual(['cost', 'grocery', 'listing']);
  });
  it('offers a receipt the grocery bill first', () => {
    expect(fileActions({ ...picture, doc_type: 'receipt' }, on)).toEqual(['grocery', 'cost']);
  });
  it('offers a listing for a rental ad read as a lease', () => {
    expect(fileActions({ ...picture, doc_type: 'lease_contract' }, on)).toContain('listing');
  });

  it('offers no listing for a PDF, or where the app cannot start one', () => {
    expect(fileActions(doc, on)).toEqual(['cost', 'grocery']);
    expect(fileActions(picture, { ...on, listing: false })).toEqual(['cost', 'grocery']);
  });
  it('offers only what the household has switched on', () => {
    expect(fileActions(picture, { ...on, feature: (id) => id === 'capture.grocery-bill' || id === 'documents.groceries' })).toEqual(['grocery']);
  });
  it('never puts a Just me file in front of the household', () => {
    expect(fileActions({ ...doc, private: true }, on)).toEqual([]);
  });
  it('a bill already added is not offered again, as a cost or a shop', () => {
    expect(fileActions({ ...doc, metadata: { filed: [{ kind: 'grocery', id: 's1', amount: 1 }] } }, on)).toEqual([]);
  });
  it('offers a reminder for an end date still ahead, unless the read suggests one', () => {
    const policy = { ...doc, doc_type: 'manual' as const, expiry_date: '2027-10-27' };
    expect(fileActions(policy, on)).toEqual(['reminder']);
    expect(fileActions(policy, { ...on, suggested: new Set(['reminder']) })).toEqual([]);
    expect(fileActions({ ...policy, expiry_date: '2025-01-01' }, on)).toEqual([]);
  });
});

describe('addFileAsCost', () => {
  it('reads the amount, store and date from the file and links it as the bill', async () => {
    json.mockResolvedValue({ total: 123.4, retailer: 'Origin', purchase_date: '2026-12-01' });
    expect(await addFileAsCost({ supabase, api, row: doc })).toMatchObject({ kind: 'cost', id: 'c1', amount: 12340 });
    expect(createOneOffCostItem.mock.calls[0][2]).toMatchObject({ name: 'Origin bill', amount: 12340, provider: 'Origin', start_date: '2026-12-01' });
    expect(linkDocument).toHaveBeenCalledWith(expect.objectContaining({ documentId: 'd1', entityType: 'cost_item', entityId: 'c1', linkRole: 'bill' }));
  });
  it('still adds the cost with no Assistant, and says to set the amount', async () => {
    json.mockRejectedValue(new Error('402'));
    const done = await addFileAsCost({ supabase, api, row: doc });
    expect(done.amount).toBeNull();
    expect(fileActionDoneLine(done).label).toBe('Added to Costs. Set the amount there');
    expect(fileActionDoneLine({ ...done, amount: 18640 }).label).toMatch(/^Added to Costs, .*186\.40$/);
  });
  it('does not read the file again when the read already gave the amount', async () => {
    await addFileAsCost({ supabase, api, row: doc }, { amount: 50, date: null });
    expect(json).not.toHaveBeenCalled();
  });
  it('leaves no cost behind when the file could not be linked', async () => {
    json.mockResolvedValue({ total: 1 });
    linkDocument.mockRejectedValueOnce(new Error('offline'));
    expect(await runFileAction('cost', { supabase, api, row: doc })).toBeNull();
    expect(update).toHaveBeenCalledWith({ deleted: true });
  });
});

describe('addFileToTodaysShop', () => {
  type Shop = Record<string, unknown> & { receipt_total_cents: number | null };
  // One shop kept in memory, so an add and its Undo act on the same row.
  let shop: Shop | null;
  beforeEach(() => {
    shop = { ...session, override_total_cents: null, receipt_path: null, cost_item_id: null };
    readTodaySession.mockImplementation(async () => shop);
    ensureSession.mockImplementation(async () => (shop = { ...session, retailer: null, override_total_cents: null, receipt_path: null, cost_item_id: null }) as never);
    updateSession.mockImplementation(async (_s, _id, patch) => {
      stored.current = shop = { ...shop!, ...patch };
      return shop as never;
    });
    stored.current = shop;
  });
  const add = (total: number | null, retailer: string | null = 'Aldi') => {
    json.mockResolvedValueOnce({ total, retailer });
    return addFileToTodaysShop({ supabase, api, row: doc });
  };

  it("sets the shop's receipt total and store, and Undo puts back what was there", async () => {
    const done = await add(88.5);
    expect(done).toMatchObject({ kind: 'grocery', id: 's1', amount: 8850, before: { shop: 'on', retailer: 'Coles' } });
    expect(shop).toMatchObject({ receipt_total_cents: 8850, retailer: 'Aldi' });
    await undoFileAction(supabase, doc, done);
    expect(unlinkDocument).toHaveBeenCalled();
    expect(shop).toMatchObject({ receipt_total_cents: null, retailer: 'Coles', tracking: 'on' });
  });

  it('two bills the same day add up, and either can be undone first', async () => {
    const a = await add(50);
    await add(30);
    expect(shop!.receipt_total_cents).toBe(8000);
    await undoFileAction(supabase, doc, a);
    expect(shop!.receipt_total_cents).toBe(3000);
  });

  it('two bills that started the shop, undone newest first, leave no shop', async () => {
    shop = null;
    const a = { ...(await add(50)), at: 1 };
    const b = { ...(await add(30)), at: 2 };
    for (const { done } of undoOrder([{ done: a }, { done: b }])) await undoFileAction(supabase, doc, done);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(shop).toMatchObject({ receipt_total_cents: null, retailer: null, tracking: 'skipped' });
  });

  it('two bills read at the same time both count', async () => {
    updateSession.mockImplementation(async (_s, _id, patch) => {
      await new Promise((r) => setTimeout(r, 5));
      return (shop = { ...shop!, ...patch }) as never;
    });
    await Promise.all([add(50), add(30)]);
    expect(shop!.receipt_total_cents).toBe(8000);
  });

  it('says so when a typed total is what counts', async () => {
    shop!.override_total_cents = 8000 as never;
    const done = await add(42.35);
    expect(shop!.override_total_cents).toBe(8000);
    expect(fileActionDoneLine(done).label).toBe("Added to today's shop. The total you typed there stays");
  });

  it('a shop that could not be read stops it, before anything is written', async () => {
    readTodaySession.mockRejectedValueOnce(new Error('offline'));
    await expect(addFileToTodaysShop({ supabase, api, row: doc })).rejects.toThrow('offline');
    expect(ensureSession).not.toHaveBeenCalled();
    expect(linkDocument).not.toHaveBeenCalled();
  });

  it('keeps the sum Groceries worked out, so an unread bill never lowers the cost line', async () => {
    await add(null, null);
    expect(syncTripLine.mock.calls[0][1]).toMatchObject({ summed_total_cents: 500 });
  });

  it('Undo of a shop that was skipped skips it again and leaves no cost line', async () => {
    shop!.tracking = 'skipped';
    const done = await add(20);
    expect(shop!.tracking).toBe('on');
    await undoFileAction(supabase, doc, done);
    expect(shop!.tracking).toBe('skipped');
    expect(syncCostLine).toHaveBeenCalledWith(supabase, expect.objectContaining({ summed_total_cents: 0, receipt_total_cents: null }), 'g1');
    expect(removed).not.toHaveBeenCalled();
  });

  it('Undo removes a shop the bill started', async () => {
    shop = null;
    const done = await add(20);
    expect(done.before?.shop).toBe('none');
    await undoFileAction(supabase, doc, done);
    expect(removed).toHaveBeenCalledTimes(1);
  });

  // The shop was done and opened again for a second one: the bill is in what the day carried over.
  it.each([['tracked already', true], ['started by the bill', false]])('Undo after a second shop takes the bill off the day (a shop %s)', async (_what, before) => {
    if (!before) shop = null;
    const done = await add(20);
    stored.current = shop = { ...shop!, carried_cents: 2000, receipt_total_cents: null, summed_total_cents: 400 };
    await undoFileAction(supabase, doc, done);
    expect(shop).toMatchObject({ carried_cents: 0, receipt_total_cents: null, tracking: before ? 'on' : 'skipped' });
    if (!before) expect(syncCostLine).toHaveBeenLastCalledWith(supabase, expect.objectContaining({ carried_cents: 0, summed_total_cents: 0 }), 'g1');
  });

  it('says it failed, and takes the link back, when the shop could not be saved', async () => {
    json.mockResolvedValue({ total: 20 });
    updateSession.mockImplementationOnce(async () => null as never);
    expect(await runFileAction('grocery', { supabase, api, row: doc })).toBeNull();
    expect(unlinkDocument).toHaveBeenCalledTimes(1);
  });
});
