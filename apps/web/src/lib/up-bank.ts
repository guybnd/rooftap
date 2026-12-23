import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  UP_API_BASE,
  addBankMatch,
  bankAccountVisible,
  bankLineAmount,
  bankRowJoint,
  costCategoryFromUp,
  normaliseBankMatch,
  readAllRows,
  paymentDay,
  shopName,
  vendorPlan,
  bankRowCountsOnLine,
  bankRowVisible,
  bankScopePeople,
  isBankShareMode,
  isLinkablePayment,
  linkedCostItem,
  upAccountRow,
  upTransactionRow,
  type BankAccountRow,
  type BankScope,
  type BankShareMode,
  type BankSharing,
  type BankTransaction,
  type UpAccountResource,
  type UpBankStatus,
  type UpTransactionResource,
  upBankConnector,
} from "@homeup/core";
import { billingMode, householdTier } from "@/lib/limits";
import { canStoreHouseholdKeys, decryptHouseholdKey } from "@/lib/ai/household-keys";
import { peopleTimeZones } from "@/lib/person-time-zone";
import { guardedRoute, memberCaller, type Handler, type MemberCaller, type RouteHandler, type RouteParams } from "@/lib/api-route";
import { saveBankAccounts, saveBankTransactions } from "@/lib/connectors/bank-feed";

// Up Bank connector: talking to Up's API for one person (packages/core
// up-bank.ts has the shapes and the why). Up allows its API for personal use
// only, so on the hosted server (ROOFTAP_BILLING=on) only the operator's own
// household (billing exempt) may connect. Self-hosted servers belong to the
// household that runs them, so everyone there may. Its manifest is
// packages/core/src/modules/costs/connectors/up-bank.ts; it writes through
// the shared bank feed path in lib/connectors/bank-feed.ts.

/** The `source` Up's rows carry (upBankConnector.source). */
export const UP_SOURCE = upBankConnector.source;

export interface UpConnectionRow {
  user_id: string;
  group_id: string;
  encrypted_token: string;
  last4: string;
  shared: boolean;
  /** Missing on servers before 20261022130000_bank_share_mode. */
  share_mode?: BankShareMode;
  /** Missing on servers before 20261022140000_bank_auto_costs. */
  auto_costs?: boolean;
  /** Missing on servers before 20261022150000_bank_weekly_digest. */
  weekly_digest?: boolean;
  hook_id: string;
  webhook_id: string | null;
  encrypted_webhook_secret: string | null;
  last_synced_at: string | null;
}

/** How far back the first sync reads. */
const FIRST_SYNC_DAYS = 90;
/** Later syncs re-read this many days, so held transactions that settle or drop out are caught. */
const RESYNC_DAYS = 7;
/** Pages of 100 per sync at most. */
const MAX_PAGES = 20;
/** A sync started this soon after the last one does nothing. */
const SYNC_COOLDOWN_MS = 60_000;

export async function upBankAllowed(admin: SupabaseClient, groupId: string): Promise<boolean> {
  if (billingMode() !== "on") return true;
  return (await householdTier(admin, groupId)) === "exempt";
}

export const UP_NOT_ALLOWED =
  "Up allows its API for personal use only, so Up Bank works on self-hosted Rooftap servers.";

/** A connection's sharing, reading the older switch where share_mode isn't there yet. */
export function shareModeOf(row: Pick<UpConnectionRow, "shared" | "share_mode">): BankShareMode {
  return isBankShareMode(row.share_mode) ? row.share_mode : row.shared ? "all" : "none";
}

export async function upConnectionRow(admin: SupabaseClient, userId: string): Promise<UpConnectionRow | null> {
  const { data } = await admin.from("up_bank_connections").select("*").eq("user_id", userId).maybeSingle();
  return (data as UpConnectionRow | null) ?? null;
}

export async function upBankStatus(admin: SupabaseClient, userId: string, groupId: string): Promise<UpBankStatus> {
  const [allowed, row, imported, sharing] = await Promise.all([
    upBankAllowed(admin, groupId),
    upConnectionRow(admin, userId),
    importedFeed(admin, userId),
    bankSharing(admin, userId, groupId).catch(() => null),
  ]);
  return {
    ...(imported !== undefined ? { imported: imported && { shareMode: row ? shareModeOf(row) : imported.shareMode } } : {}),
    ...(sharing ? { householdShared: othersShare(sharing) } : {}),
    allowed,
    canStore: canStoreHouseholdKeys(),
    connection: row
      ? {
          last4: row.last4,
          shared: shareModeOf(row) !== "none",
          shareMode: shareModeOf(row),
          ...(row.auto_costs !== undefined ? { autoCosts: row.auto_costs } : {}),
          ...(row.weekly_digest !== undefined ? { weeklyDigest: row.weekly_digest } : {}),
          live: !!row.webhook_id,
          lastSyncedAt: row.last_synced_at,
        }
      : null,
  };
}

/**
 * Whether this person has imported accounts, with their sharing choice from
 * bank_feed_settings. Undefined on a server before 20261028140000_bank_csv_import.
 */
async function importedFeed(admin: SupabaseClient, userId: string): Promise<{ shareMode: BankShareMode } | null | undefined> {
  const [{ count, error }, settings] = await Promise.all([
    admin.from("bank_accounts").select("id", { count: "exact", head: true }).eq("user_id", userId).neq("source", UP_SOURCE),
    admin.from("bank_feed_settings").select("share_mode").eq("user_id", userId).maybeSingle(),
  ]);
  if (error || settings.error) return undefined;
  if (!count) return null;
  const mode = settings.data?.share_mode;
  return { shareMode: isBankShareMode(mode) ? mode : "none" };
}

/** A `bank_feed_settings` row: one person's sharing for bank connectors other than Up. */
export interface BankFeedSettingsRow {
  user_id: string;
  group_id: string;
  share_mode: BankShareMode;
  auto_costs: boolean;
}

/** Everyone's bank feed settings in a household; empty on servers without the table. */
export async function bankFeedSettingsRows(admin: SupabaseClient, groupId: string): Promise<BankFeedSettingsRow[]> {
  const { data, error } = await admin.from("bank_feed_settings").select("user_id, group_id, share_mode, auto_costs").eq("group_id", groupId);
  return error ? [] : ((data ?? []) as BankFeedSettingsRow[]);
}

/**
 * Saves a person's sharing choices for every bank connector: the feed
 * settings row, and their Up connection when they have one, so both stay in
 * step. Quietly does nothing for the feed settings on servers without the table.
 */
export async function saveBankFeedSettings(
  admin: SupabaseClient,
  owner: { userId: string; groupId: string },
  patch: { shareMode?: BankShareMode; autoCosts?: boolean },
  opts: { up?: boolean } = {},
): Promise<string | null> {
  const now = new Date().toISOString();
  const { data: current } = await admin.from("bank_feed_settings").select("share_mode, auto_costs").eq("user_id", owner.userId).maybeSingle();
  await admin.from("bank_feed_settings").upsert({
    user_id: owner.userId,
    group_id: owner.groupId,
    share_mode: patch.shareMode ?? current?.share_mode ?? "none",
    auto_costs: patch.autoCosts ?? current?.auto_costs ?? false,
    updated_at: now,
  });
  if (!opts.up) return null;
  const existing = await upConnectionRow(admin, owner.userId);
  if (!existing) return null;
  const { error } = await admin
    .from("up_bank_connections")
    .update({
      ...(patch.shareMode !== undefined ? { shared: patch.shareMode !== "none", ...(existing.share_mode !== undefined ? { share_mode: patch.shareMode } : {}) } : {}),
      ...(patch.autoCosts !== undefined && existing.auto_costs !== undefined ? { auto_costs: patch.autoCosts } : {}),
      updated_at: now,
    })
    .eq("user_id", owner.userId);
  return error ? error.message : null;
}

// ── Up's API ─────────────────────────────────────────────────────────────

export class UpApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function upFetch<T>(token: string, pathOrUrl: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const url = pathOrUrl.startsWith("https://") ? pathOrUrl : `${UP_API_BASE}${pathOrUrl}`;
  // Only Up's own API ever gets the token, whatever a `next` link says.
  if (!url.startsWith(`${UP_API_BASE}/`)) throw new UpApiError("Unexpected Up address.", 502);
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new UpApiError("Couldn't reach Up. Try again in a minute.", 502);
  }
  if (res.status === 401) throw new UpApiError("Up didn't accept that token. Make a new one at api.up.com.au.", 401);
  if (res.status === 429) throw new UpApiError("Up is limiting requests right now. Try again in a minute.", 429);
  if (!res.ok) throw new UpApiError(`Up answered with an error (${res.status}).`, 502);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Throws an UpApiError when Up refuses the token. */
export async function checkUpToken(token: string): Promise<void> {
  await upFetch(token, "/util/ping");
}

async function upAccounts(token: string): Promise<UpAccountResource[]> {
  const accounts: UpAccountResource[] = [];
  let next: string | null = "/accounts?page[size]=100";
  while (next) {
    const page: { data: UpAccountResource[]; links: { next: string | null } } = await upFetch(token, next);
    accounts.push(...page.data);
    next = page.links.next;
  }
  return accounts;
}

/** Saves this person's accounts and balances, and drops accounts Up no longer lists (closed savers). */
async function saveAccounts(admin: SupabaseClient, row: UpConnectionRow, accounts: UpAccountResource[]): Promise<Map<string, string>> {
  const owner = { groupId: row.group_id, userId: row.user_id };
  await saveBankAccounts(admin, owner, UP_SOURCE, accounts.map((a) => upAccountRow(a, owner)), { prune: true });
  return new Map(accounts.map((a) => [a.id, a.attributes.displayName]));
}

/**
 * Reads this person's recent transactions from Up into `bank_transactions`.
 * The first sync reads 90 days; later ones re-read the last week, and drop
 * held transactions in that window that Up no longer lists. Returns how many
 * rows were saved, or null when the last sync was under a minute ago.
 */
export async function syncUp(admin: SupabaseClient, row: UpConnectionRow, opts: { force?: boolean } = {}): Promise<number | null> {
  const now = Date.now();
  if (!opts.force && row.last_synced_at && now - Date.parse(row.last_synced_at) < SYNC_COOLDOWN_MS) return null;
  const token = decryptHouseholdKey(row.encrypted_token);
  if (!token) throw new UpApiError("The saved token can't be read on this server. Connect Up again.", 409);

  const sinceMs = row.last_synced_at
    ? Date.parse(row.last_synced_at) - RESYNC_DAYS * 86_400_000
    : now - FIRST_SYNC_DAYS * 86_400_000;
  const since = new Date(sinceMs).toISOString();
  const accounts = await saveAccounts(admin, row, await upAccounts(token));

  const rows: Omit<BankTransaction, "id">[] = [];
  let next: string | null = `/transactions?page[size]=100&filter[since]=${encodeURIComponent(since)}`;
  for (let page = 0; next && page < MAX_PAGES; page++) {
    const body: { data: UpTransactionResource[]; links: { next: string | null } } = await upFetch(token, next);
    for (const t of body.data) rows.push(upTransactionRow(t, { groupId: row.group_id, userId: row.user_id }, accounts));
    next = body.links.next;
  }

  const saveError = await saveBankTransactions(admin, rows);
  if (saveError) throw new UpApiError(`Transactions couldn't be saved: ${saveError}`, 500);

  // Held transactions Up dropped (a hold released) leave no trace in a list,
  // so they go when they're missing from a complete read of the window.
  if (!next) {
    const listed = new Set(rows.map((r) => r.external_id));
    const { data: held } = await admin
      .from("bank_transactions")
      .select("id, external_id")
      .eq("user_id", row.user_id)
      .eq("source", UP_SOURCE)
      .eq("status", "HELD")
      .gte("occurred_at", since);
    const gone = (held ?? []).filter((h) => !listed.has(h.external_id as string)).map((h) => h.id as string);
    if (gone.length) await admin.from("bank_transactions").delete().in("id", gone);
  }

  await applyBankLinks(admin, row.group_id, { userId: row.user_id, since });

  await admin
    .from("up_bank_connections")
    .update({ last_synced_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString() })
    .eq("user_id", row.user_id);
  return rows.length;
}

// ── Links to cost lines ──────────────────────────────────────────────────

export interface BankLinkRow {
  cost_item_id: string;
  group_id: string;
  match: string;
  keep_amount: boolean;
  /** Fits joint-account payments only (rules the server made). Missing before 20261022140000_bank_auto_costs. */
  joint_only?: boolean;
  created_by: string | null;
  created_at: string;
}

/**
 * The household's rules, oldest first, with those of deleted cost lines
 * apart. A deleted line's rule stays stored, so undoing the delete brings it
 * back, but it files nothing: the oldest rule that fits wins, and it would
 * keep its payee from every line made later.
 */
async function bankLinkRules(admin: SupabaseClient, groupId: string): Promise<{ live: BankLinkRow[]; ofDeletedLines: BankLinkRow[] }> {
  const { data } = await admin.from("bank_links").select("*, cost_items(deleted)").eq("group_id", groupId).order("created_at");
  const live: BankLinkRow[] = [];
  const ofDeletedLines: BankLinkRow[] = [];
  for (const { cost_items: line, ...rule } of (data ?? []) as (BankLinkRow & { cost_items?: { deleted?: boolean } | null })[]) {
    (line?.deleted ? ofDeletedLines : live).push(rule);
  }
  return { live, ofDeletedLines };
}

/** The household's rules that file payments, oldest first. */
export async function bankLinkRows(admin: SupabaseClient, groupId: string): Promise<BankLinkRow[]> {
  return (await bankLinkRules(admin, groupId)).live;
}

/**
 * Applies the household's link rules to stored payments: every payment a rule
 * fits gets that cost line, and a payment no rule fits any more loses its
 * line. Payments linked by hand stay as they are. Then joint payments still
 * without a line are filed for people who turned that on, lines the bank made
 * follow their payments, and each line that keeps its amount in step takes
 * its latest settled payment's amount. Limit it to one person's payments
 * since an instant after a read from Up; leave both out after a rule changes.
 */
export async function applyBankLinks(
  admin: SupabaseClient,
  groupId: string,
  scope: { userId?: string; since?: string } = {},
): Promise<void> {
  const { live, ofDeletedLines } = await bankLinkRules(admin, groupId);
  let rules = live;
  // Joint accounts per person don't depend on who's looking.
  const sharing = await bankSharing(admin, "", groupId);
  if (!(await linkPass(admin, groupId, rules, sharing, scope))) return;
  if (await autoFileJointPayments(admin, groupId, rules, ofDeletedLines, sharing)) {
    rules = await bankLinkRows(admin, groupId);
    await linkPass(admin, groupId, rules, sharing, { since: new Date(Date.now() - AUTO_FILE_DAYS * DAY_MS).toISOString() });
  }
  await dropEmptyBankLineCopies(admin, groupId);
  await refreshBankLines(admin, groupId, rules, sharing);
  await keepAmountsInStep(admin, groupId, rules);
}

type LinkRow = Pick<
  BankTransaction,
  "id" | "user_id" | "account_id" | "account_name" | "description" | "raw_text" | "tags" | "amount_cents" | "is_transfer" | "cost_item_id" | "link_kind"
>;

/** Moves payments to the line the rules pick. False when the payments couldn't be read. */
async function linkPass(
  admin: SupabaseClient,
  groupId: string,
  rules: BankLinkRow[],
  sharing: BankSharing,
  scope: { userId?: string; since?: string },
): Promise<boolean> {
  const { data, error } = await readAllRows<LinkRow>(() => {
    let query = admin
      .from("bank_transactions")
      .select("id, user_id, account_id, account_name, description, raw_text, tags, amount_cents, is_transfer, cost_item_id, link_kind")
      .eq("group_id", groupId)
      .or("link_kind.is.null,link_kind.eq.rule");
    if (scope.userId) query = query.eq("user_id", scope.userId);
    if (scope.since) query = query.gte("occurred_at", scope.since);
    return query;
  });
  if (error) {
    console.warn("[up-bank] links not applied", error.message);
    return false;
  }

  // Group the changes by target so each line costs one update.
  const moves = new Map<string, string[]>();
  for (const t of data ?? []) {
    const target = linkedCostItem(t, rules, bankRowJoint(t, sharing));
    if ((t.cost_item_id ?? null) === target) continue;
    const key = target ?? "";
    moves.set(key, [...(moves.get(key) ?? []), t.id]);
  }
  for (const [target, ids] of moves) {
    for (let i = 0; i < ids.length; i += 500) {
      await admin
        .from("bank_transactions")
        .update(target ? { cost_item_id: target, link_kind: "rule" } : { cost_item_id: null, link_kind: null })
        .in("id", ids.slice(i, i + 500));
    }
  }
  return true;
}

// ── Filing joint payments as costs ───────────────────────────────────────

const DAY_MS = 86_400_000;
/** How far back filing looks for joint payments without a line. */
const AUTO_FILE_DAYS = 90;
/** Payees shorter than this are filed one payment at a time: as a rule they'd fit too much. */
const AUTO_RULE_MIN = 3;
/** The longest a rule's match may grow when payees join a line (bank_links.match). */
const MATCH_MAX = 1000;

function squashName(text: string | null | undefined): string {
  return (text ?? "").trim().replace(/\s+/g, " ").toUpperCase();
}

type FileRow = LinkRow & Pick<BankTransaction, "external_id" | "category" | "occurred_at" | "source">;

/**
 * Files payments from joint accounts that no rule fits under a cost line for
 * their payee, for each person who turned it on and shares their joint
 * accounts. A payee with a line of the same name (or provider) joins it;
 * any other gets a new line, marked as the bank's, in the category Up gave
 * its payments. Each gets a rule for joint payments, so later ones follow
 * and a move to another category is remembered. A payee whose line a person
 * deleted gets no new one. True when anything changed.
 */
async function autoFileJointPayments(
  admin: SupabaseClient,
  groupId: string,
  rules: BankLinkRow[],
  ofDeletedLines: BankLinkRow[],
  sharing: BankSharing,
): Promise<boolean> {
  const [{ data: conns }, feeds] = await Promise.all([
    admin.from("up_bank_connections").select("*").eq("group_id", groupId),
    bankFeedSettingsRows(admin, groupId),
  ]);
  const upConns = (conns ?? []) as UpConnectionRow[];
  const withUp = new Set(upConns.map((c) => c.user_id));
  const people = [
    ...upConns.filter((c) => c.auto_costs === true && shareModeOf(c) !== "none").map((c) => c.user_id),
    // People with only imported statements keep the choice in their feed settings.
    ...feeds.filter((f) => !withUp.has(f.user_id) && f.auto_costs && f.share_mode !== "none").map((f) => f.user_id),
  ];
  if (!people.length) return false;

  const since = new Date(Date.now() - AUTO_FILE_DAYS * DAY_MS).toISOString();
  const { data, error } = await readAllRows<FileRow>(
    () =>
      admin
        .from("bank_transactions")
        .select("id, external_id, user_id, account_id, account_name, description, raw_text, tags, amount_cents, is_transfer, category, occurred_at, cost_item_id, link_kind, source")
        .eq("group_id", groupId)
        .in("user_id", people)
        .is("cost_item_id", null)
        .eq("hidden", false)
        .eq("is_transfer", false)
        .lt("amount_cents", 0)
        .gte("occurred_at", since),
    { by: "occurred_at", descending: true },
  );
  if (error) {
    console.warn("[up-bank] joint payments not filed", error.message);
    return false;
  }
  const rows = (data ?? []).filter((r) => bankRowJoint(r, sharing));
  if (!rows.length) return false;

  // One entry per payee; a joint payment read by two people counts once.
  const payees = new Map<string, { name: string; rows: FileRow[]; seen: Set<string> }>();
  for (const r of rows) {
    const name = normaliseBankMatch(r.description);
    if (!name || name.startsWith("#")) continue;
    const entry = payees.get(squashName(name)) ?? { name, rows: [], seen: new Set<string>() };
    payees.set(squashName(name), entry);
    entry.rows.push(r);
    entry.seen.add(r.external_id);
  }
  if (!payees.size) return false;

  const { data: lines } = await admin.from("cost_items").select("id, name, provider").eq("group_id", groupId).eq("deleted", false);
  const lineFor = new Map<string, string>();
  for (const l of (lines ?? []) as { id: string; name: string; provider: string | null }[]) {
    for (const key of [squashName(l.name), squashName(l.provider)]) if (key && !lineFor.has(key)) lineFor.set(key, l.id);
  }

  const newLines: Record<string, unknown>[] = [];
  const newLineKeys: string[] = [];
  const joined: { lineId: string; key: string }[] = [];
  const now = new Date();
  const zoneOf = await peopleTimeZones(admin, people);
  for (const [key, payee] of payees) {
    const existing = lineFor.get(key);
    if (existing) {
      joined.push({ lineId: existing, key });
      continue;
    }
    if (linkedCostItem(payee.rows[0], ofDeletedLines, true)) continue;
    const unique = payee.rows.filter((r, i, all) => all.findIndex((o) => o.external_id === r.external_id) === i);
    const plan = vendorPlan(unique, now, (p) => paymentDay(p, zoneOf(p.user_id)));
    if (!plan) continue;
    const upCategory = mostCommon(unique.map((r) => r.category).filter((c): c is string => !!c));
    const category = costCategoryFromUp(upCategory);
    newLines.push({
      group_id: groupId,
      name: shopName(payee.name).slice(0, 200),
      category,
      amount: plan.amountCents,
      cadence: plan.cadence,
      is_estimate: bankLineEstimate(plan.estimate, category),
      start_date: plan.startDate,
      provider: payee.name.slice(0, 200),
      bank_source: "up",
      // The database allows one live line per key (uniq_bank_payee_line), so
      // a second run filing the same payee at once joins this line.
      bank_payee_key: key,
      created_by: unique[0].user_id,
    });
    newLineKeys.push(key);
  }

  if (newLines.length) {
    const made = await keepFirstBankLines(admin, groupId, await insertBankLines(admin, newLines));
    for (const m of made) joined.push({ lineId: m.id, key: squashName(m.provider) });
  }
  if (!joined.length) return false;

  // A rule per payee where the name is long enough; otherwise the payments
  // are filed by hand, one by one.
  const ruleFor = new Map(rules.map((r) => [r.cost_item_id, r]));
  const newRules = new Map<string, Record<string, unknown>>();
  const byHand = new Map<string, string[]>();
  for (const { lineId, key } of joined) {
    const payee = payees.get(key);
    if (!payee) continue;
    if (payee.name.length < AUTO_RULE_MIN) {
      byHand.set(lineId, [...(byHand.get(lineId) ?? []), ...payee.rows.map((r) => r.id)]);
      continue;
    }
    const rule = ruleFor.get(lineId);
    const pending = newRules.get(lineId);
    if (rule) {
      const match = addBankMatch(rule.match, payee.name);
      if (match && match.length <= MATCH_MAX) {
        await admin.from("bank_links").update({ match, updated_at: new Date().toISOString() }).eq("cost_item_id", lineId);
        ruleFor.set(lineId, { ...rule, match });
      }
      // A rule that has the payee already picks these up on the next pass.
    } else if (pending) {
      const match = addBankMatch(pending.match as string, payee.name);
      if (match && match.length <= MATCH_MAX) pending.match = match;
    } else {
      newRules.set(lineId, {
        cost_item_id: lineId,
        group_id: groupId,
        match: payee.name,
        keep_amount: false,
        joint_only: true,
        created_by: payee.rows[0].user_id,
      });
    }
  }
  if (newRules.size) {
    const { error: ruleError } = await admin.from("bank_links").upsert([...newRules.values()], { onConflict: "cost_item_id" });
    if (ruleError) console.warn("[up-bank] rules not saved", ruleError.message);
  }
  for (const [lineId, ids] of byHand) {
    for (let i = 0; i < ids.length; i += 500) {
      await admin.from("bank_transactions").update({ cost_item_id: lineId, link_kind: "manual" }).in("id", ids.slice(i, i + 500));
    }
  }
  return true;
}

/**
 * A grocery line the bank makes is always an estimate. A fixed grocery line
 * is a shopping trip's actual cost, one per household per day
 * (uniq_grocery_actual_cost_line), so a fixed one would clash with a trip or
 * with another shop paid the same day.
 */
function bankLineEstimate(estimate: boolean, category: string): boolean {
  return estimate || category === "grocery_estimate";
}

/**
 * Inserts the bank's new lines. When the batch fails, each goes in on its
 * own, so one bad line doesn't hold back the rest. A line another run made
 * first for the same payee (unique violation on uniq_bank_payee_line) is
 * read back and used in its place.
 */
export async function insertBankLines(admin: SupabaseClient, lines: Record<string, unknown>[]): Promise<{ id: string; provider: string }[]> {
  const { data, error } = await admin.from("cost_items").insert(lines).select("id, provider");
  if (!error) return (data ?? []) as { id: string; provider: string }[];
  const made: { id: string; provider: string }[] = [];
  for (const line of lines) {
    const one = await admin.from("cost_items").insert(line).select("id, provider").single();
    if (!one.error) {
      made.push(one.data as { id: string; provider: string });
      continue;
    }
    if (one.error.code === UNIQUE_VIOLATION && line.bank_payee_key) {
      const first = await admin
        .from("cost_items")
        .select("id, provider")
        .eq("group_id", line.group_id as string)
        .eq("bank_payee_key", line.bank_payee_key as string)
        .eq("deleted", false)
        .maybeSingle();
      if (first.data) {
        made.push(first.data as { id: string; provider: string });
        continue;
      }
    }
    console.warn("[up-bank] cost line not made", line.name, one.error.message);
  }
  return made;
}

const UNIQUE_VIOLATION = "23505";

/**
 * Two reads can file the same payee at once (Up sends a webhook when a
 * payment is made and again when it settles, and opening Costs syncs too),
 * so each makes a line. After its insert, a run reads the payee's lines
 * again and keeps the oldest: a newer copy it made goes, and its payments
 * join the oldest line instead.
 */
async function keepFirstBankLines(
  admin: SupabaseClient,
  groupId: string,
  made: { id: string; provider: string }[],
): Promise<{ id: string; provider: string }[]> {
  if (!made.length) return made;
  const { data, error } = await admin
    .from("cost_items")
    .select("id, provider, created_at")
    .eq("group_id", groupId)
    .eq("bank_source", "up")
    .eq("deleted", false)
    .in("provider", [...new Set(made.map((m) => m.provider))]);
  if (error || !data) return made;
  const first = new Map<string, BankLineRow>();
  for (const l of data as BankLineRow[]) {
    const key = squashName(l.provider);
    const kept = first.get(key);
    if (!kept || bankLineOlder(l, kept)) first.set(key, l);
  }
  const extra = made.filter((m) => {
    const kept = first.get(squashName(m.provider));
    return kept && kept.id !== m.id;
  });
  if (extra.length) await admin.from("cost_items").update({ deleted: true }).in("id", extra.map((m) => m.id));
  return made.map((m) => {
    const kept = first.get(squashName(m.provider));
    return kept ? { id: kept.id, provider: m.provider } : m;
  });
}

interface BankLineRow {
  id: string;
  provider: string | null;
  created_at: string;
}

function bankLineOlder(a: BankLineRow, b: BankLineRow): boolean {
  const at = Date.parse(a.created_at);
  const bt = Date.parse(b.created_at);
  return at !== bt ? at < bt : a.id < b.id;
}

/** A copy has to be this old before the clean-up removes it, so a run still filing it is done. */
const DUPLICATE_GRACE_MS = 10 * 60_000;

/**
 * The bank's empty copies of a payee's line: for each payee with more than
 * one line the bank made, every line with no payments and older than the
 * grace period, unless all of them are empty, when the oldest stays. A line
 * with payments is never a copy, so lines a person split by hand stay.
 */
export function emptyBankLineCopies(
  lines: readonly BankLineRow[],
  paymentsPerLine: ReadonlyMap<string, number>,
  now: number,
): { keep: string; drop: string[] }[] {
  const byPayee = new Map<string, BankLineRow[]>();
  for (const l of lines) {
    const key = squashName(l.provider);
    if (!key) continue;
    byPayee.set(key, [...(byPayee.get(key) ?? []), l]);
  }
  const out: { keep: string; drop: string[] }[] = [];
  for (const group of byPayee.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => (bankLineOlder(a, b) ? -1 : 1));
    const keep = sorted.find((l) => (paymentsPerLine.get(l.id) ?? 0) > 0) ?? sorted[0];
    const drop = sorted
      .filter((l) => l.id !== keep.id && !(paymentsPerLine.get(l.id) ?? 0) && now - Date.parse(l.created_at) >= DUPLICATE_GRACE_MS)
      .map((l) => l.id);
    if (drop.length) out.push({ keep: keep.id, drop });
  }
  return out;
}

/**
 * Removes the empty copies of bank lines that two runs made at once, with
 * their link rules, so each payee has one line. A copy's rule moves to the
 * kept line when that line has none.
 */
async function dropEmptyBankLineCopies(admin: SupabaseClient, groupId: string): Promise<void> {
  const { data: lines, error } = await admin
    .from("cost_items")
    .select("id, provider, created_at")
    .eq("group_id", groupId)
    .eq("bank_source", "up")
    .eq("deleted", false)
    .not("provider", "is", null);
  if (error || !lines?.length) return;
  const keys = new Map<string, number>();
  for (const l of lines as BankLineRow[]) keys.set(squashName(l.provider), (keys.get(squashName(l.provider)) ?? 0) + 1);
  const candidates = (lines as BankLineRow[]).filter((l) => (keys.get(squashName(l.provider)) ?? 0) > 1);
  if (!candidates.length) return;
  const { data: paid, error: paidError } = await readAllRows<{ cost_item_id: string }>(() =>
    admin.from("bank_transactions").select("id, cost_item_id").in("cost_item_id", candidates.map((l) => l.id)),
  );
  if (paidError) return;
  const payments = new Map<string, number>();
  for (const p of paid ?? []) payments.set(p.cost_item_id, (payments.get(p.cost_item_id) ?? 0) + 1);
  const copies = emptyBankLineCopies(candidates, payments, Date.now());
  if (!copies.length) return;
  const { data: rules } = await admin
    .from("bank_links")
    .select("cost_item_id")
    .in("cost_item_id", copies.flatMap((c) => [c.keep, ...c.drop]));
  const ruled = new Set(((rules ?? []) as { cost_item_id: string }[]).map((r) => r.cost_item_id));
  for (const { keep, drop } of copies) {
    const moving = ruled.has(keep) ? undefined : drop.find((id) => ruled.has(id));
    if (moving) await admin.from("bank_links").update({ cost_item_id: keep }).eq("cost_item_id", moving);
    const gone = drop.filter((id) => id !== moving && ruled.has(id));
    if (gone.length) await admin.from("bank_links").delete().in("cost_item_id", gone);
    await admin.from("cost_items").update({ deleted: true }).in("id", drop).eq("group_id", groupId);
  }
}

function mostCommon(values: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | null = null;
  for (const [v, n] of counts) if (best == null || n > counts.get(best)!) best = v;
  return best;
}

/**
 * Keeps each line the bank made in step with its payments: how often and how
 * much (core vendorPlan). Its name and category stay the household's. The
 * line is shared, so only payments their person let onto it count
 * (core bankRowCountsOnLine).
 */
async function refreshBankLines(admin: SupabaseClient, groupId: string, rules: readonly BankLinkRow[], sharing: BankSharing): Promise<void> {
  const { data: lines, error } = await admin
    .from("cost_items")
    .select("id, amount, cadence, is_estimate, category, start_date")
    .eq("group_id", groupId)
    .eq("bank_source", "up")
    .eq("deleted", false);
  // Before 20261022140000_bank_auto_costs there's no bank_source column.
  if (error || !lines?.length) return;
  const since = new Date(Date.now() - 400 * DAY_MS).toISOString();
  type PaidRow = Pick<
    BankTransaction,
    "external_id" | "user_id" | "account_id" | "account_name" | "link_kind" | "cost_item_id" | "amount_cents" | "occurred_at" | "is_transfer" | "source"
  >;
  const { data: paid, error: paidError } = await readAllRows<PaidRow>(() =>
    admin
      .from("bank_transactions")
      .select("id, external_id, user_id, account_id, account_name, link_kind, cost_item_id, amount_cents, occurred_at, is_transfer, source")
      .eq("group_id", groupId)
      .not("cost_item_id", "is", null)
      .eq("hidden", false)
      .gte("occurred_at", since),
  );
  if (paidError) return;
  const byLine = new Map<string, Map<string, PaidRow>>();
  const authors = new Map(rules.map((r) => [r.cost_item_id, r.created_by]));
  for (const p of paid ?? []) {
    if (!p.cost_item_id || p.is_transfer || !bankRowCountsOnLine(p, sharing, authors.get(p.cost_item_id))) continue;
    const m = byLine.get(p.cost_item_id) ?? new Map();
    byLine.set(p.cost_item_id, m);
    m.set(p.external_id, p);
  }
  const now = new Date();
  const zoneOf = await peopleTimeZones(admin, (paid ?? []).map((p) => p.user_id));
  for (const line of lines as { id: string; amount: number; cadence: string; is_estimate: boolean; category: string; start_date: string | null }[]) {
    const plan = vendorPlan([...(byLine.get(line.id)?.values() ?? [])], now, (p) => paymentDay(p, zoneOf(p.user_id)));
    if (!plan) continue;
    const estimate = bankLineEstimate(plan.estimate, line.category);
    // A one-off sits on its latest payment's day; a regular line keeps its start.
    const startDate = plan.cadence === "one_off" ? plan.startDate : line.start_date;
    if (plan.amountCents === line.amount && plan.cadence === line.cadence && estimate === line.is_estimate && startDate === line.start_date) continue;
    await admin
      .from("cost_items")
      .update({ amount: plan.amountCents, cadence: plan.cadence, is_estimate: estimate, start_date: startDate })
      .eq("id", line.id)
      .eq("group_id", groupId);
  }
}

/**
 * Sets each keep-in-step line's amount from its settled payments: the latest
 * for a fixed line, the rolling average of the latest three for an estimate
 * (a bill that changes, like electricity). Only
 * payments the person who made the link can see count, so nobody's private
 * account sets a shared line.
 */
async function keepAmountsInStep(admin: SupabaseClient, groupId: string, rules: BankLinkRow[]): Promise<void> {
  for (const rule of rules.filter((r) => r.keep_amount && r.created_by)) {
    const sharing = await bankSharing(admin, rule.created_by!, groupId);
    const { data: recent } = await admin
      .from("bank_transactions")
      .select("external_id, user_id, account_id, account_name, amount_cents, is_transfer")
      .eq("cost_item_id", rule.cost_item_id)
      .in("user_id", bankScopePeople(sharing, "all"))
      .eq("status", "SETTLED")
      .eq("hidden", false)
      .order("occurred_at", { ascending: false })
      .limit(20);
    // A joint payment read by two people is one payment, not two of the latest three.
    const seen = new Set<string>();
    const paid = ((recent ?? []) as Pick<BankTransaction, "external_id" | "user_id" | "account_id" | "account_name" | "amount_cents" | "is_transfer">[]).filter((r) => {
      if (!bankRowVisible(r, sharing, "all") || !isLinkablePayment(r) || seen.has(r.external_id)) return false;
      seen.add(r.external_id);
      return true;
    });
    const { data: line } = await admin.from("cost_items").select("is_estimate").eq("id", rule.cost_item_id).maybeSingle();
    const amount = bankLineAmount(
      paid.map((r) => Number(r.amount_cents)),
      (line as { is_estimate?: boolean } | null)?.is_estimate === true,
    );
    if (amount == null) continue;
    await admin
      .from("cost_items")
      .update({ amount })
      .eq("id", rule.cost_item_id)
      .eq("group_id", groupId)
      .neq("amount", amount);
  }
}

// ── Webhooks ─────────────────────────────────────────────────────────────

/**
 * The address Up should push to, or null when this server can't be reached
 * from the internet (plain http, localhost, a .local name or a bare private
 * IP). Without one, transactions arrive when someone opens Costs.
 */
export function upWebhookUrl(origin: string, hookId: string): string | null {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (url.protocol !== "https:") return null;
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan")) return null;
  if (/^(10|127)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^\[/.test(host)) return null;
  return `${url.origin}/api/up-bank/webhook/${hookId}`;
}

export async function createUpWebhook(token: string, url: string): Promise<{ id: string; secretKey: string }> {
  const res = await upFetch<{ data: { id: string; attributes: { secretKey: string } } }>(token, "/webhooks", {
    method: "POST",
    body: { data: { attributes: { url, description: "Rooftap" } } },
  });
  return { id: res.data.id, secretKey: res.data.attributes.secretKey };
}

/** Best effort: a webhook Up can't find is already gone. */
export async function deleteUpWebhook(token: string, id: string): Promise<void> {
  try {
    await upFetch(token, `/webhooks/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (err) {
    console.warn("[up-bank] webhook delete failed", err instanceof Error ? err.message : err);
  }
}

/** Up signs each delivery with an HMAC-SHA256 of the raw body, hex, in X-Up-Authenticity-Signature. */
export function upSignatureValid(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Saves or removes the one transaction a webhook event names. */
export async function applyUpEvent(
  admin: SupabaseClient,
  row: UpConnectionRow,
  token: string,
  event: { eventType: string; transactionId: string | null },
): Promise<void> {
  if (!event.transactionId) return;
  if (event.eventType === "TRANSACTION_DELETED") {
    await admin
      .from("bank_transactions")
      .delete()
      .eq("user_id", row.user_id)
      .eq("source", UP_SOURCE)
      .eq("external_id", event.transactionId);
    return;
  }
  if (event.eventType !== "TRANSACTION_CREATED" && event.eventType !== "TRANSACTION_SETTLED") return;
  const [res, accountList] = await Promise.all([
    upFetch<{ data: UpTransactionResource }>(token, `/transactions/${encodeURIComponent(event.transactionId)}`),
    upAccounts(token),
  ]);
  const accounts = await saveAccounts(admin, row, accountList);
  const saved = upTransactionRow(res.data, { groupId: row.group_id, userId: row.user_id }, accounts);
  const error = await saveBankTransactions(admin, [saved]);
  if (error) throw new Error(error);
  await applyBankLinks(admin, row.group_id, {
    userId: row.user_id,
    since: new Date(Date.parse(saved.occurred_at) - 60_000).toISOString(),
  });
}

// ── Reading ──────────────────────────────────────────────────────────────

/**
 * Whether someone else in the household shares bank data the viewer can see:
 * everything, or joint accounts they have.
 */
function othersShare(s: BankSharing): boolean {
  return Object.entries(s.modes).some(([u, m]) => u !== s.viewerId && (m === "all" || (m === "joint" && !!s.joint[u]?.ids.length)));
}

/** Who shares what in the household, for one viewer. */
export async function bankSharing(admin: SupabaseClient, viewerId: string, groupId: string): Promise<BankSharing> {
  const [{ data: conns }, { data: joint }, feeds] = await Promise.all([
    admin.from("up_bank_connections").select("*").eq("group_id", groupId),
    admin.from("bank_accounts").select("user_id, external_id, name").eq("group_id", groupId).eq("ownership", "JOINT"),
    bankFeedSettingsRows(admin, groupId),
  ]);
  // Up's choice wins for people who have it; the two are kept in step (saveBankFeedSettings).
  const modes: Record<string, BankShareMode> = {};
  for (const f of feeds) if (isBankShareMode(f.share_mode)) modes[f.user_id] = f.share_mode;
  for (const c of (conns ?? []) as UpConnectionRow[]) modes[c.user_id] = shareModeOf(c);
  const jointBy: Record<string, { ids: string[]; names: string[] }> = {};
  for (const a of (joint ?? []) as { user_id: string; external_id: string; name: string }[]) {
    const entry = (jointBy[a.user_id] ??= { ids: [], names: [] });
    entry.ids.push(a.external_id);
    entry.names.push(a.name);
  }
  return { viewerId, modes, joint: jointBy };
}

/**
 * Accounts a person may see in a scope (core's BankScope): 'household' is
 * what each person shares, 'mine' the viewer's personal (non-joint) accounts, 'all' both.
 */
export async function visibleBankAccounts(
  admin: SupabaseClient,
  userId: string,
  groupId: string,
  scope: BankScope,
): Promise<BankAccountRow[]> {
  const sharing = await bankSharing(admin, userId, groupId);
  const people = bankScopePeople(sharing, scope);
  if (!people.length) return [];
  const { data, error } = await admin
    .from("bank_accounts")
    .select("*")
    .eq("group_id", groupId)
    .in("user_id", people)
    .order("created_at");
  if (error) throw new Error(error.message);
  // The viewer's own copy of a joint account comes first, so it's the one kept.
  return ((data ?? []) as BankAccountRow[])
    .filter((a) => bankAccountVisible(a, sharing, scope))
    .sort((a, b) => Number(b.user_id === userId) - Number(a.user_id === userId));
}

/**
 * Transactions a person may see in a scope between two instants, newest
 * first. `before` and `hidden` narrow it for the Money view's list.
 */
export async function visibleBankTransactions(
  admin: SupabaseClient,
  input: {
    userId: string;
    groupId: string;
    from?: string;
    to?: string;
    /** Only the newest this many, for a page of the list. Left out, every row between the two instants. */
    limit?: number;
    /** Always named by the caller, so an answer the household reads never takes "all" by default. */
    scope: BankScope;
    hidden?: boolean;
    /** Filled with how many rows the read returned before the scope filter and the oldest one's time, for paging. */
    read?: { count: number; oldest: string | null };
  },
): Promise<BankTransaction[]> {
  const { scope } = input;
  const sharing = await bankSharing(admin, input.userId, input.groupId);
  const people = bankScopePeople(sharing, scope);
  if (!people.length) return [];
  const { data, error } = await readAllRows<BankTransaction>(
    () => {
      let query = admin.from("bank_transactions").select("*").eq("group_id", input.groupId).in("user_id", people);
      if (input.from) query = query.gte("occurred_at", input.from);
      if (input.to) query = query.lt("occurred_at", input.to);
      if (input.hidden !== undefined) query = query.eq("hidden", input.hidden);
      return query;
    },
    { by: "occurred_at", descending: true, max: input.limit },
  );
  if (error) throw new Error(error.message);
  if (input.read) {
    input.read.count = data?.length ?? 0;
    input.read.oldest = data?.length ? data[data.length - 1].occurred_at : null;
  }
  return (data ?? []).filter((r) => bankRowVisible(r, sharing, scope));
}

// ── Route front half ─────────────────────────────────────────────────────

/** What a bank route works with. `shared: false`: only the person asking reads the answer. */
export type BankCaller = MemberCaller & { shared: false };

/** An /api/up-bank or /api/bank-import route: a signed-in person in a household. An error from Up answers with its own words. */
export function bankRoute<P extends RouteParams = RouteParams>(handler: Handler<BankCaller, P>): RouteHandler<P> {
  return guardedRoute<BankCaller, P>(
    async (req) => {
      const caller = await memberCaller(req, {});
      return caller instanceof Response ? caller : { ...caller, shared: false };
    },
    { onError: upErrorResponse },
    handler
  );
}

/** Up's own refusals, in its words. Anything else is ours: the route builder reports it and answers for it. */
function upErrorResponse(err: unknown) {
  if (!(err instanceof UpApiError)) return undefined;
  return NextResponse.json({ error: err.message }, { status: err.status === 401 ? 400 : err.status });
}
