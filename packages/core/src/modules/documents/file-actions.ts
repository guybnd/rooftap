// HOUP-1063: what a new file can also become, one tap each on the Filed card:
// a cost, today's grocery bill, a home search listing (a picture, on the
// phone) or a reminder before its end date. The old add sheets asked this
// before they saved the file; now the file is saved first and these are
// offers. Each one works from the saved document, with or without an
// Assistant: when the server can't read the amount, the cost or shop is still
// made and the person sets it there.
//
// What was done is kept on the row (metadata.filed), so a second tap or a
// second device never does it twice and Undo can take it back.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Document, DocType, GrocerySession } from '../../types';
import { AI_TIMEOUT_MS, ApiError, type ApiClient } from '../../api-client';
import type { ModuleFeatureId } from '../../module-features';
import { addDaysISO, todayISO } from '../../date-utils';
import { formatBill } from '../../money-format';
import { deleteReminders, reminderKey, syncDocumentReminder } from '../../reminders';
import { reportError } from '../../report';
import { createOneOffCostItem } from '../costs/cost-items';
import {
  applyReceiptLearning,
  ensureSession,
  fetchGroceryItemsFromServer,
  readTodaySession,
  isBoughtToday,
  syncCostLine,
  syncTripLine,
  updateSession,
  type ParsedReceipt,
} from '../groceries/grocery-sessions';
import { documentLinkHref, linkDocument, unlinkDocument } from './documents';

export type FileActionKind = 'cost' | 'grocery' | 'listing' | 'reminder';

/** One thing a file was turned into. `amount` in cents, null when it could not be read. */
export interface FileActionDone {
  kind: Exclude<FileActionKind, 'listing'>;
  /** The cost, grocery session or reminder to-do. */
  id: string;
  amount: number | null;
  /** How today's shop was before this bill ('none': this bill started it), so Undo can put it back. */
  before?: { shop: 'none' | GrocerySession['tracking']; retailer: string | null };
  /** The store this bill set on the shop. */
  retailer?: string | null;
  /** The shop has a total someone typed, which stays what counts in Costs. */
  typedTotal?: boolean;
  /** Rooftap added it when told to (HOUP-1056): it shows with the answer and has its own Undo there, and here only stops a second one. */
  told?: boolean;
  /** When it was added (ms), so Undo goes back in the opposite order. */
  at?: number;
}

/** Newest first: a shop goes back to how it was before the first bill only when the first bill is taken off last. */
export function undoOrder<T extends { done: FileActionDone }>(all: readonly T[]): T[] {
  return [...all].sort((a, b) => (b.done.at ?? 0) - (a.done.at ?? 0));
}

let shopTurn: Promise<unknown> = Promise.resolve();
/** Runs changes to today's shop one after the other, so two bills read at the same time never add to the same old total. */
function inShopTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = shopTurn.then(work, work);
  // The caller hears about a failure from `run`; the next in line only waits for it.
  const done = () => undefined;
  shopTurn = run.then(done, done);
  return run;
}

/** What the card's button says. */
export const FILE_ACTION_LABEL: Record<FileActionKind, string> = {
  cost: 'Cost',
  grocery: 'Grocery bill',
  listing: 'Listing',
  reminder: 'Reminder',
};


/** Papers nobody pays: no cost is offered for them. */
const NO_COST = new Set<DocType>(['manual', 'appliance_manual', 'id_personal']);
/** What a grocery receipt can be filed as before anyone looked at it. */
const MAYBE_GROCERY = new Set<DocType>(['receipt', 'invoice', 'photo', 'other']);

/** What a picture of a rental ad can be read as: it often says lease, bond and dates. */
const MAYBE_LISTING = new Set<DocType>(['photo', 'other', 'lease_contract']);

type ActionRow = Pick<Document, 'doc_type' | 'mime_type' | 'expiry_date' | 'private' | 'metadata'>;

function allDone(row: Pick<Document, 'metadata'>): FileActionDone[] {
  const filed = (row.metadata ?? {}).filed;
  return Array.isArray(filed) ? (filed as FileActionDone[]) : [];
}

/** What the file was already turned into from its own buttons. */
export function fileActionsDone(row: Pick<Document, 'metadata'>): FileActionDone[] {
  return allDone(row).filter((d) => !d.told);
}

/** The costs Rooftap added when told to, that were not taken back. */
export function costsRooftapAdded(row: Pick<Document, 'metadata'>): FileActionDone[] {
  return allDone(row).filter((d) => d.told);
}

/** The metadata change that forgets a cost Rooftap added, once it was taken back. */
export function forgetToldPatch(row: Pick<Document, 'metadata'>, id: string): Pick<Document, 'metadata'> {
  return { metadata: { ...(row.metadata ?? {}), filed: allDone(row).filter((d) => !(d.told && d.id === id)) } };
}

/** Whether the file's money is already in Costs or a shop. */
export function fileIsPaid(row: Pick<Document, 'metadata'>): boolean {
  return allDone(row).some((d) => d.kind === 'cost' || d.kind === 'grocery');
}

/** Whether doing this now would do it twice, or show a Just me file's bill to the household. */
export function fileActionRefused(row: Pick<Document, 'metadata' | 'private'>, kind: FileActionKind): boolean {
  if (kind === 'cost' || kind === 'grocery') return !!row.private || fileIsPaid(row);
  return kind === 'reminder' && fileActionsDone(row).some((d) => d.kind === 'reminder');
}

/** The metadata change that records one more thing done. */
export function fileActionDonePatch(row: Pick<Document, 'metadata'>, done: FileActionDone): Pick<Document, 'metadata'> {
  return { metadata: { ...(row.metadata ?? {}), filed: [...allDone(row), done] } };
}

/**
 * What one tap can turn this file into, likeliest first. A Just me file is
 * offered nothing the household would see. A bill is a cost or a shop, never
 * both, or its money would count twice.
 */
export function fileActions(
  row: ActionRow,
  ctx: {
    feature: (id: ModuleFeatureId) => boolean;
    /** The app can start a listing from a saved picture (the phone). */
    listing: boolean;
    /** The kinds the read already suggests on the card, so nothing is offered twice. */
    suggested: ReadonlySet<string>;
    today?: string;
  }
): FileActionKind[] {
  const done = fileActionsDone(row);
  const out: FileActionKind[] = [];
  if (!row.private) {
    const paid = fileIsPaid(row);
    if (!paid && !ctx.suggested.has('cost') && !NO_COST.has(row.doc_type) && ctx.feature('capture.cost') && ctx.feature('documents.costs')) out.push('cost');
    if (!paid && MAYBE_GROCERY.has(row.doc_type) && ctx.feature('capture.grocery-bill') && ctx.feature('documents.groceries')) {
      if (row.doc_type === 'receipt') out.unshift('grocery');
      else out.push('grocery');
    }
  }
  const picture = (row.mime_type ?? '').startsWith('image/');
  if (picture && ctx.listing && MAYBE_LISTING.has(row.doc_type) && ctx.feature('capture.listing')) out.push('listing');
  if (
    row.expiry_date &&
    row.expiry_date.slice(0, 10) >= (ctx.today ?? todayISO()) &&
    !ctx.suggested.has('reminder') &&
    !done.some((d) => d.kind === 'reminder') &&
    ctx.feature('tasks.from-document')
  )
    out.push('reminder');
  return out;
}

/** What the card says once it is done, and where it went. */
export function fileActionDoneLine(done: FileActionDone): { label: string; href: string } {
  if (done.kind === 'reminder') return { label: 'Reminder added', href: `/tasks?focus=${done.id}` };
  const cost = done.kind === 'cost';
  const place = cost ? 'Added to Costs' : "Added to today's shop";
  return {
    label: done.typedTotal ? `${place}. The total you typed there stays` : done.amount != null ? `${place}, ${formatBill(done.amount)}` : `${place}. Set the amount there`,
    href: documentLinkHref({ entity_type: cost ? 'cost_item' : 'grocery_session', entity_id: done.id }),
  };
}

interface ActionArgs {
  supabase: SupabaseClient;
  api: ApiClient;
  row: Document;
}

const cents = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null);
/** A real day, or null: the model can answer with any text. */
const day = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && addDaysISO(v, 0) === v ? v : null);

/** The bill's store, date and total read by the server from the saved file; null with no Assistant, an older server or an unreadable file. */
async function readBill({ api, row }: ActionArgs): Promise<ParsedReceipt | null> {
  try {
    return await api.json<ParsedReceipt>('/api/parse-receipt', { method: 'POST', body: JSON.stringify({ documentId: row.id }) }, { timeoutMs: AI_TIMEOUT_MS });
  } catch (e) {
    // The bill is still added, and the card says to set its amount. An answer
    // from the server (no Assistant, nothing to read) is not worth a report.
    if (!(e instanceof ApiError)) reportError('[documents] could not read a bill', e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Makes the file a new cost with the file linked as its bill. `known` is what the read of the file already suggested. */
export async function addFileAsCost(args: ActionArgs, known?: { amount: number | null; date: string | null }): Promise<FileActionDone> {
  const { supabase, row } = args;
  const bill = cents(known?.amount) == null ? await readBill(args) : null;
  const amount = cents(known?.amount) ?? cents(bill?.total);
  const item = await createOneOffCostItem(supabase, row.group_id, {
    name: row.title || row.filename,
    amount: amount ?? 0,
    category: 'other',
    provider: bill?.retailer ?? null,
    start_date: day(known?.date) ?? day(bill?.purchase_date) ?? todayISO(),
  });
  try {
    await linkDocument({ supabase, documentId: row.id, groupId: row.group_id, entityType: 'cost_item', entityId: item.id, linkRole: 'bill' });
  } catch (e) {
    // A cost with no bill would look like a second one on the next tap.
    await removeCost(supabase, item.id);
    throw e;
  }
  return { kind: 'cost', id: item.id, amount, at: Date.now() };
}

async function removeCost(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('cost_items').update({ deleted: true }).eq('id', id);
  if (error) throw new Error(error.message);
}

const boughtToday = (items: Awaited<ReturnType<typeof fetchGroceryItemsFromServer>>) =>
  items.filter((i) => !i.deleted && isBoughtToday(i)).reduce((sum, i) => sum + (i.last_price ?? i.price_cents ?? 0), 0);

/**
 * Makes the file a bill of today's shop (started when there is none): its
 * total, its store and the prices on it. A second bill the same day adds to
 * the first. If a step fails, what was done so far is taken back.
 */
export async function addFileToTodaysShop(args: ActionArgs): Promise<FileActionDone> {
  const { supabase, row } = args;
  const items = await fetchGroceryItemsFromServer(supabase, row.group_id);
  const { existing, started } = await inShopTurn(async () => {
    const existing = await readTodaySession(supabase, row.group_id);
    return { existing, started: existing ?? (await ensureSession(supabase, row.group_id, 'on', boughtToday(items))) };
  });
  if (!started) throw new Error("Could not start today's shop.");
  const done: FileActionDone = {
    kind: 'grocery',
    id: started.id,
    amount: null,
    before: { shop: !existing ? 'none' : existing.tracking, retailer: started.retailer },
    retailer: null,
    at: Date.now(),
  };
  try {
    await linkDocument({ supabase, documentId: row.id, groupId: row.group_id, entityType: 'grocery_session', entityId: started.id, linkRole: 'receipt' });
    const bill = await readBill(args);
    await inShopTurn(async () => {
      // The read can take a minute, so add to the shop as it is now.
      const session = (await readTodaySession(supabase, row.group_id)) ?? started;
      const amount = cents(bill?.total);
      const patch: Partial<GrocerySession> = { tracking: 'on' };
      if (amount != null) patch.receipt_total_cents = (session.receipt_total_cents ?? 0) + amount;
      if (bill?.retailer) patch.retailer = bill.retailer;
      const saved = await updateSession(supabase, session.id, patch);
      if (!saved) throw new Error("Could not save today's shop.");
      done.amount = amount;
      done.retailer = bill?.retailer ?? null;
      if (saved.override_total_cents != null) done.typedTotal = true;
      // Groceries keeps the sum of its items itself; this only brings the cost line up to the bill.
      await syncTripLine(supabase, saved, row.group_id);
    });
    if (bill) {
      // Learning prices is a bonus: the bill is already in.
      await applyReceiptLearning(supabase, row.group_id, bill, items).catch((e: unknown) =>
        reportError('[documents] could not learn prices from a bill', e instanceof Error ? e.message : String(e))
      );
    }
    return done;
  } catch (e) {
    await undoFileAction(supabase, row, done).catch((u: unknown) =>
      reportError('[documents] could not take a bill off the shop', u instanceof Error ? u.message : String(u))
    );
    throw e;
  }
}

/** Adds the file's reminder before its end date, the same one the edit form keeps in step. */
export async function addFileReminder({ supabase, row }: Pick<ActionArgs, 'supabase' | 'row'>): Promise<FileActionDone> {
  const id = await syncDocumentReminder(supabase, { id: row.id, groupId: row.group_id, name: row.title || row.filename, expiryDate: row.expiry_date, asked: true });
  if (!id) throw new Error('Could not add the reminder.');
  return { kind: 'reminder', id, amount: null };
}

/** Takes back one thing a file was turned into (the card's Undo). */
export async function undoFileAction(supabase: SupabaseClient, row: Pick<Document, 'id' | 'group_id'>, done: FileActionDone): Promise<void> {
  if (done.kind === 'reminder') {
    await deleteReminders(supabase, row.group_id, [reminderKey('document', row.id, 'expiry')]);
    return;
  }
  const cost = done.kind === 'cost';
  // The money goes first: a failure after it leaves only a link to nothing.
  if (cost) await removeCost(supabase, done.id);
  else await inShopTurn(() => takeBillOffShop(supabase, row.group_id, done));
  await unlinkDocument(supabase, { document_id: row.id, entity_type: cost ? 'cost_item' : 'grocery_session', entity_id: done.id });
}

/** Takes one bill's amount off its shop, and puts back how the shop was before the first one. */
async function takeBillOffShop(supabase: SupabaseClient, groupId: string, done: FileActionDone): Promise<void> {
  const { data, error } = await supabase.from('grocery_sessions').select('*').eq('id', done.id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return;
  const session = data as GrocerySession;
  const patch: Partial<GrocerySession> = {};
  const total = session.receipt_total_cents;
  // A total smaller than the bill was set by someone since: it stays.
  if (done.amount != null && total != null && total >= done.amount) patch.receipt_total_cents = total - done.amount || null;
  // The shop was done and opened again since: its bill is in what the day carried over.
  else if (done.amount != null && total == null && (session.carried_cents ?? 0) >= done.amount) patch.carried_cents = session.carried_cents! - done.amount;
  if (done.retailer && session.retailer === done.retailer) patch.retailer = done.before?.retailer ?? null;
  const left = 'receipt_total_cents' in patch ? patch.receipt_total_cents : total;
  // A shop that was not being tracked goes back to that, unless it holds another bill or total now.
  const untrack = done.before?.shop !== 'on' && left == null && session.override_total_cents == null && !session.receipt_path && !(patch.carried_cents ?? session.carried_cents);
  if (untrack) patch.tracking = 'skipped';
  const next = Object.keys(patch).length ? await updateSession(supabase, session.id, patch) : session;
  if (!next) throw new Error("Could not change today's shop.");
  if (untrack) {
    // No spend means no cost line (syncCostLine), whatever the items' prices add up to.
    await syncCostLine(supabase, { ...next, summed_total_cents: 0 }, groupId);
    if (next.cost_item_id && !(await updateSession(supabase, next.id, { cost_item_id: null }))) throw new Error("Could not change today's shop.");
    if (done.before?.shop === 'none') await supabase.from('grocery_sessions').delete().eq('id', next.id);
    return;
  }
  await syncTripLine(supabase, next, groupId);
}

/** Does one offer. The reason it failed goes to the log, and the card shows plain words. */
export async function runFileAction(
  kind: FileActionDone['kind'],
  args: ActionArgs,
  known?: { amount: number | null; date: string | null }
): Promise<FileActionDone | null> {
  try {
    if (kind === 'cost') return await addFileAsCost(args, known);
    if (kind === 'grocery') return await addFileToTodaysShop(args);
    return await addFileReminder(args);
  } catch (e) {
    reportError(`[documents] could not turn a file into a ${kind}`, e instanceof Error ? e.message : String(e));
    return null;
  }
}
