import { reportError } from '../../report';
import { authGateway } from '../../auth/gateway';
import type { SupabaseClient } from '@supabase/supabase-js';
import { answered } from '../../data/kept-reads';
import { learnItemPrice } from './item-library';
import { matchGrocery } from './grocery-match';
import { isCatalogName } from './shelf-life-defaults';
import type { GrocerySession, GroceryItem } from '../../types';
import type { DocumentUploadInput } from '../documents/documents';
import { gateUpload } from '../../data/file-gate-client';
import { readAllRows } from '../../data/read-all-rows';
import { isFeatureEnabled } from '../../module-features';
import { getEnabledModules } from '../../modules-store';
import { formatDate } from '../../locale';
import { todayISO } from '../../date-utils';

const BUCKET = 'cost-documents';

/** Local calendar day as YYYY-MM-DD. */
export const todayStr = todayISO;

/** "13 Jun" style label for a YYYY-MM-DD string. */
export function formatDateLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  return formatDate(dt, { day: 'numeric', month: 'short' });
}

/** An item counts toward today's session if it was marked Got it today. */
export function isBoughtToday(item: GroceryItem, date = todayStr()): boolean {
  return item.status === 'bought' && (item.last_purchased_at ?? '').slice(0, 10) === date;
}

/**
 * The day's total: a typed total wins. Otherwise it is the day's earlier shops
 * plus this one, by its receipt or else the summed typical prices.
 */
export function effectiveSessionTotal(
  s: Pick<GrocerySession, 'override_total_cents' | 'receipt_total_cents' | 'summed_total_cents' | 'carried_cents'>
): number {
  return s.override_total_cents ?? (s.carried_cents ?? 0) + (s.receipt_total_cents ?? s.summed_total_cents ?? 0);
}

/** Whether a finished trip can open again. Not on a server from before `carried_cents`: its total would go down to the second shop's. */
export const canReopenTrip = (s: GrocerySession | null | undefined): s is GrocerySession =>
  !!s && s.tracking === 'on' && !!s.closed_at && s.carried_cents !== undefined;

/**
 * Opens a finished trip again for a second shop that day. Its total so far is
 * carried, since its items are at home by now and no longer in the cart. Null
 * when someone else opened it meanwhile: read again. Throws when it could not
 * be saved.
 */
export async function reopenTrip(supabase: SupabaseClient, session: GrocerySession): Promise<GrocerySession | null> {
  const { data, error } = await supabase
    .from('grocery_sessions')
    .update({
      carried_cents: effectiveSessionTotal(session),
      summed_total_cents: 0,
      receipt_total_cents: null,
      override_total_cents: null,
      closed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', session.id)
    .eq('closed_at', session.closed_at)
    .select()
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as GrocerySession) ?? null;
}

/**
 * All of the household's grocery rows, straight from the server (the capture
 * sheet sums today's bought items before the groceries store has loaded).
 * HOUP-908.
 */
export async function fetchGroceryItemsFromServer(supabase: SupabaseClient, groupId: string): Promise<GroceryItem[]> {
  const result = await readAllRows<GroceryItem>(() => supabase.from('grocery_items').select('*').eq('group_id', groupId));
  return answered<GroceryItem>(result);
}

const todaySessionQuery = (supabase: SupabaseClient, groupId: string) =>
  supabase.from('grocery_sessions').select('*').eq('group_id', groupId).eq('session_date', todayStr()).maybeSingle();

/** Today's shop, or null when there is none. Throws when it could not be read, so a failed read never looks like "no shop". */
export async function readTodaySession(supabase: SupabaseClient, groupId: string): Promise<GrocerySession | null> {
  const { data, error } = await todaySessionQuery(supabase, groupId);
  if (error) throw new Error(error.message);
  return (data as GrocerySession) ?? null;
}

/**
 * Everything on the list that is marked Got it, as the server has it now: what
 * a trip's total and the tidy-up of an earlier day's rows go by. This device's
 * own copy can be hours old. Throws when it could not be read.
 */
export async function readGotItems(supabase: SupabaseClient, groupId: string): Promise<GroceryItem[]> {
  const { data, error } = await readAllRows<GroceryItem>(() =>
    supabase.from('grocery_items').select('*').eq('group_id', groupId).eq('status', 'bought').eq('deleted', false),
  );
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Start today's session with this total, or give the one already there this answer. Its total stays: it may be newer. */
export async function ensureSession(
  supabase: SupabaseClient,
  groupId: string,
  tracking: 'on' | 'skipped',
  summedCents: number
): Promise<GrocerySession | null> {
  // getSession reads the stored session; getUser was an extra auth round trip
  // in front of the upsert, on the Track tap's critical path. created_by is
  // attribution only (RLS checks the group, not this field).
  const { data: { session } } = await authGateway.getSession(supabase);
  const day = todayStr();
  const { data: made, error } = await supabase
    .from('grocery_sessions')
    .upsert(
      { group_id: groupId, session_date: day, tracking, summed_total_cents: summedCents, created_by: session?.user.id },
      { onConflict: 'group_id,session_date', ignoreDuplicates: true }
    )
    .select()
    .maybeSingle();
  if (error) { reportError('ensureSession failed:', error.message ?? error); return null; }
  if (made) return made as GrocerySession;
  const { data: there, error: refused } = await supabase
    .from('grocery_sessions')
    .update({ tracking, updated_at: new Date().toISOString() })
    .eq('group_id', groupId)
    .eq('session_date', day)
    .select()
    .single();
  if (refused) { reportError('ensureSession failed:', refused.message ?? refused); return null; }
  return there as GrocerySession;
}

/**
 * Saves the total of an open trip, over the total it was read with. Null when
 * someone changed that total or ended the trip meanwhile: read again and work
 * it out again. Throws when it could not be saved.
 */
export async function saveTripTotal(supabase: SupabaseClient, session: GrocerySession, cents: number): Promise<GrocerySession | null> {
  if (session.summed_total_cents === cents) return session;
  const { data, error } = await supabase
    .from('grocery_sessions')
    .update({ summed_total_cents: cents, updated_at: new Date().toISOString() })
    .eq('id', session.id)
    .eq('summed_total_cents', session.summed_total_cents)
    .eq('tracking', 'on')
    .is('closed_at', null)
    .select()
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as GrocerySession) ?? null;
}

export async function updateSession(
  supabase: SupabaseClient,
  id: string,
  patch: Partial<GrocerySession>,
): Promise<GrocerySession | null> {
  const { data, error } = await supabase
    .from('grocery_sessions')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) { reportError('updateSession failed:', error.message ?? error); return null; }
  return data as GrocerySession;
}

/**
 * Upsert the single Costs line for a session (actual, kept alongside the recurring
 * estimate). A session with no real spend — e.g. started by accident then undone —
 * produces NO cost line: any existing one is deleted so it doesn't linger in Costs
 * (and, because a grocery "actual" supersedes that month's estimate in the
 * projection, a $0 line would otherwise wipe out the month's grocery forecast).
 */
export async function syncCostLine(
  supabase: SupabaseClient,
  session: GrocerySession,
  groupId: string,
  /** False keeps an existing line in sync but never inserts one (Costs off). */
  createLine = true,
): Promise<string | null> {
  return (await writeCostLine(supabase, session, groupId, createLine)).id;
}

/** syncCostLine, and whether everything it had to write was saved. */
async function writeCostLine(
  supabase: SupabaseClient,
  session: GrocerySession,
  groupId: string,
  createLine: boolean,
): Promise<{ id: string | null; saved: boolean }> {
  let saved = true;
  const { data: { user } } = await authGateway.getUser(supabase);
  const amount = effectiveSessionTotal(session);

  // Resolve the live cost-line id from the DB, not the (possibly stale) local
  // session — another member may have created/linked it since this client read.
  let costItemId: string | null = session.cost_item_id ?? null;
  const { data: fresh } = await supabase
    .from('grocery_sessions')
    .select('cost_item_id')
    .eq('id', session.id)
    .maybeSingle();
  if (fresh) costItemId = (fresh.cost_item_id as string | null) ?? null;

  if (amount <= 0) {
    if (costItemId) {
      const { error } = await supabase.from('cost_items').delete().eq('id', costItemId);
      if (error) {
        reportError('cost line delete failed:', error.message ?? error);
        return { id: costItemId, saved: false };
      }
    }
    return { id: null, saved };
  }

  const name = `Groceries · ${formatDateLabel(session.session_date)}${session.retailer ? ` · ${session.retailer}` : ''}`;
  const payload = {
    group_id: groupId,
    name,
    category: 'grocery_estimate',
    amount,
    cadence: 'one_off',
    is_estimate: false,
    start_date: session.session_date,
    linked_section: 'groceries',
    provider: session.retailer ?? null,
    created_by: user?.id,
  };

  if (costItemId) {
    const { error } = await supabase.from('cost_items').update(payload).eq('id', costItemId);
    if (error) {
      reportError('cost line update failed:', error.message ?? error);
      saved = false;
    }
  } else if (!createLine) {
    return { id: null, saved };
  } else {
    const { data, error } = await supabase.from('cost_items').insert(payload).select('id').single();
    if (!error) {
      costItemId = (data?.id as string) ?? null;
    } else if (error.code === '23505') {
      // Lost the insert race: the partial unique index (one grocery actual per
      // group/day) rejected us. Adopt the line the other member just created.
      const { data: existing } = await supabase
        .from('cost_items')
        .select('id')
        .eq('group_id', groupId)
        .eq('start_date', session.session_date)
        .eq('category', 'grocery_estimate')
        .eq('is_estimate', false)
        // Only a trip's own line: another cost of that day belongs to whoever added it.
        .eq('linked_section', 'groceries')
        .maybeSingle();
      if (existing?.id) {
        await supabase.from('cost_items').update(payload).eq('id', existing.id);
        costItemId = existing.id as string;
      } else {
        reportError('cost line insert failed:', error.message ?? error);
        return { id: null, saved: false };
      }
    } else {
      reportError('cost line insert failed:', error.message ?? error);
      return { id: null, saved: false };
    }
  }

  // Mirror the session's receipt photo onto the cost line so it's viewable in Costs.
  if (costItemId) await syncReceiptDocument(supabase, costItemId, session, user?.id ?? null);
  return { id: costItemId, saved };
}

/**
 * Keep the session's receipt photo mirrored as a `cost_documents` row on its
 * grocery cost line, so it shows under the line in the Costs document viewer.
 * Idempotent; removes stale receipt docs when the photo is replaced.
 */
async function syncReceiptDocument(
  supabase: SupabaseClient,
  costItemId: string,
  session: GrocerySession,
  userId: string | null,
): Promise<void> {
  if (!session.receipt_path || !userId) return; // cost_documents.uploaded_by is NOT NULL
  const { data } = await supabase
    .from('cost_documents')
    .select('id, storage_path')
    .eq('cost_item_id', costItemId)
    .eq('doc_type', 'receipt');
  const rows = (data ?? []) as { id: string; storage_path: string }[];

  const stale = rows.filter((r) => r.storage_path !== session.receipt_path).map((r) => r.id);
  if (stale.length) await supabase.from('cost_documents').delete().in('id', stale);

  if (!rows.some((r) => r.storage_path === session.receipt_path)) {
    const { error } = await supabase.from('cost_documents').insert({
      cost_item_id: costItemId,
      storage_path: session.receipt_path,
      filename: session.receipt_name ?? 'receipt',
      doc_type: 'receipt',
      uploaded_by: userId,
    });
    if (error) reportError('receipt cost-document link failed:', error.message ?? error);
  }
}

/** What the Costs line shows of a session. */
const lineOf = (s: GrocerySession) => `${effectiveSessionTotal(s)}|${s.retailer ?? ''}|${s.receipt_path ?? ''}`;

/**
 * Brings the session's Costs line in step with the session as it is stored:
 * makes it, changes it or removes it, and links it. Someone else can change the
 * session while this writes, and the older line could then land last, so it
 * looks again afterwards. `saved` is false when the line could not be written.
 *
 * `createLine` defaults to the household's switches right now, so callers that
 * don't pass it are covered too.
 */
export async function syncTripLine(
  supabase: SupabaseClient,
  session: GrocerySession,
  groupId: string,
  // Modules: a shopping trip writing its cost line needs costs and groceries (module-features.ts).
  createLine: boolean = isFeatureEnabled('costs.from-groceries', getEnabledModules()),
): Promise<{ session: GrocerySession; saved: boolean }> {
  // Costs is off and this trip has no cost line: nothing to write.
  if (!createLine && !session.cost_item_id) return { session, saved: true };
  let now = session;
  for (let tries = 0; tries < 3; tries++) {
    // Costs off with a line already linked: keep that line in sync (or remove
    // it at $0) so Costs is right when it comes back, but never insert a new one.
    // One write after the other: each look is at what the last one left.
    // eslint-disable-next-line no-await-in-loop
    const { id, saved } = await writeCostLine(supabase, now, groupId, createLine);
    if (!saved) return { session: now, saved };
    // eslint-disable-next-line no-await-in-loop
    const { data, error } = await supabase.from('grocery_sessions').select('*').eq('id', session.id).maybeSingle();
    if (error || !data) return { session: { ...now, cost_item_id: id }, saved: !error };
    const then = now;
    now = data as GrocerySession;
    // Link changes go both ways: a new line links, a removed one unlinks.
    if ((now.cost_item_id ?? null) !== id) {
      // eslint-disable-next-line no-await-in-loop
      const linked = await updateSession(supabase, session.id, { cost_item_id: id });
      if (!linked) return { session: now, saved: false };
      now = linked;
    }
    if (lineOf(now) === lineOf(then)) return { session: now, saved: true };
  }
  return { session: now, saved: false };
}

/**
 * Upload a receipt image/PDF to the cost-documents bucket; returns its storage
 * path. HOUP-94: takes the platform-neutral `DocumentUploadInput` (mirrors the
 * `uploadDocument` seam HOUP-83 introduced) instead of a browser `File` — web
 * keeps a thin `File`-adapting wrapper (apps/web/src/lib/grocery-sessions.ts).
 */
export async function uploadReceipt(
  supabase: SupabaseClient,
  groupId: string,
  sessionDate: string,
  input: DocumentUploadInput,
  /** The grocery trip the receipt is for; without it the receipt goes straight to Supabase Storage. */
  sessionId?: string
): Promise<{ path: string; name: string } | null> {
  const ext = input.filename.includes('.') ? input.filename.split('.').pop() : 'jpg';
  const path = `${groupId}/grocery-receipts/${sessionDate}-${Date.now()}.${ext}`;
  // Through the file gate when the server has it and the trip is known; it names the path.
  if (sessionId && input.mimeType) {
    const gated = await gateUpload('grocery-receipt', { groupId, itemId: sessionId, filename: input.filename, mimeType: input.mimeType, sizeBytes: input.sizeBytes, body: input.body, uri: input.uri })
      .catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }));
    if (gated && 'error' in gated) { reportError('receipt upload failed:', gated.error); return null; }
    if (gated) return { path: gated.path, name: input.filename };
  }
  // Callers always pass an in-memory body.
  if (!input.body) return null;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, input.body, { upsert: true, contentType: input.mimeType ?? undefined });
  if (error) { reportError('receipt upload failed:', error.message ?? error); return null; }
  return { path, name: input.filename };
}

export interface ParsedReceipt {
  retailer?: string | null;
  purchase_date?: string | null;
  total?: number | null; // dollars
  line_items?: Array<{ name?: string; quantity?: number | null; unit_price?: number | null; total_price?: number | null }>;
}

// What a till prints around a product's name: sizes and counts ("3L", "180g",
// "12pk", "x2"), and "full cream", which is a kind of milk and not cream.
const RECEIPT_NOISE = /\b\d+(?:[.,]\d+)?\s*(?:kg|g|mg|ml|l|lt|litres?|pk|pack|ea|each|x|cm|m)?\b|\bx\s*\d+\b|\bfull cream\b|[^\p{L}\p{N}\s'&-]/giu;

/**
 * The list item a receipt line is, or null. A product's name ends with what it
 * is ("WW Full Cream Milk 3L" is milk), so the line must end with the item's
 * whole name: Shampoo is not Ham. The longest known name decides, from the
 * list or the built-in catalog, so "Peanut butter" is never Butter. No match
 * leaves the price alone: a wrong price is worse than an old one.
 */
export function receiptLineItem(line: string, items: readonly GroceryItem[]): GroceryItem | null {
  const whole = matchGrocery(line, items);
  if (whole) return whole;
  const words = line.replace(RECEIPT_NOISE, ' ').trim().split(/\s+/).filter(Boolean);
  for (let from = 0; from < words.length; from++) {
    const name = words.slice(from).join(' ');
    const item = matchGrocery(name, items);
    if (item) return item;
    if (isCatalogName(name)) return null;
  }
  return null;
}

/**
 * Learn prices from a parsed receipt: for each line that is an item on the
 * list, its price now, and the household's typical price under the item's own
 * name. A till's own wording never goes into the library, where it would show
 * up as a suggestion.
 */
export async function applyReceiptLearning(
  supabase: SupabaseClient,
  groupId: string,
  parsed: ParsedReceipt,
  items: GroceryItem[]
): Promise<void> {
  for (const line of parsed.line_items ?? []) {
    const name = (line.name ?? '').trim();
    const unit = line.unit_price ?? (line.total_price != null && line.quantity ? line.total_price / line.quantity : null);
    if (!name || unit == null || unit <= 0) continue;
    const item = receiptLineItem(name, items);
    if (!item) continue;
    const cents = Math.round(unit * 100);
    await learnItemPrice(supabase, groupId, item.name, cents);
    await supabase.from('grocery_items').update({ price_cents: cents, last_price: cents }).eq('id', item.id);
  }
}

/** Where the trip's total came from, for its caption. */
export function sessionTotalSource(session: GrocerySession): string {
  return session.override_total_cents != null ? 'manual total' : session.receipt_total_cents != null ? 'from receipt' : 'estimated';
}
