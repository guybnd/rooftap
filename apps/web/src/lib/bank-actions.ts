import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addBankMatch,
  bankAmountsVary,
  bankRowVisible,
  bankLineAmount,
  costCategoryFromUp,
  guessCadence,
  normaliseBankMatch,
  ownCostCategory,
  paymentDay,
  readAllRows,
  shopName,
  squashVendor,
  type BankScope,
  type BankTransaction,
  type CostCategory,
  type MakeCostPreview,
} from "@homeup/core";
import {
  applyBankLinks,
  bankLinkRows,
  bankSharing,
  visibleBankTransactions,
} from "@/lib/up-bank";
import { personTimeZone } from "@/lib/person-time-zone";
import { compareStrings } from '@homeup/core';

// The changes a person can make to bank data in Rooftap, shared by the app's
// routes and the assistant's tools so both follow the same rules: only the
// person who connected an account changes its payments, cost lines must be in
// the caller's household, and nothing is ever sent to the bank.

export interface BankCaller {
  admin: SupabaseClient;
  userId: string;
  groupId: string;
  /**
   * The household reads the answer (its shared chat, or a shared device), so
   * only payments the household shares can be opened or changed.
   */
  shared: boolean;
}

export type BankResult<T> = { ok: T } | { error: string; status: number };

export const NOT_OWNER =
  "Only the person who connected this account can change it.";
const NOTE_MAX = 500;
const LOOKBACK_MS = 400 * 86_400_000;

const scopeOf = (c: BankCaller): BankScope => (c.shared ? "household" : "all");

export async function bankTransactionRow(
  c: BankCaller,
  id: string,
): Promise<BankTransaction | null> {
  const { data } = await c.admin
    .from("bank_transactions")
    .select("*")
    .eq("id", id)
    .eq("group_id", c.groupId)
    .maybeSingle();
  const row = (data as BankTransaction | null) ?? null;
  if (!row || !c.shared) return row;
  return bankRowVisible(row, await bankSharing(c.admin, c.userId, c.groupId), "household") ? row : null;
}

export async function costItemInGroup(
  c: BankCaller,
  costItemId: string,
): Promise<boolean> {
  const { data } = await c.admin
    .from("cost_items")
    .select("id")
    .eq("id", costItemId)
    .eq("group_id", c.groupId)
    .maybeSingle();
  return !!data;
}

export interface BankTransactionChange {
  hidden?: boolean;
  note?: string | null;
  /** A cost line id files it by hand; null gives it back to the link rules. */
  costItemId?: string | null;
  /** A Costs category for this payment alone; null follows its line again. */
  costCategory?: CostCategory | null;
}

/** Hide, note or file one of the caller's own payments. */
export async function changeBankTransaction(
  c: BankCaller,
  id: string,
  change: BankTransactionChange,
): Promise<BankResult<BankTransaction>> {
  const row = await bankTransactionRow(c, id);
  if (!row) return { error: "Payment not found.", status: 404 };
  if (row.user_id !== c.userId) return { error: NOT_OWNER, status: 403 };

  const patch: Record<string, unknown> = {};
  if (typeof change.hidden === "boolean") patch.hidden = change.hidden;
  if (change.note !== undefined)
    patch.note = (change.note ?? "").trim().slice(0, NOTE_MAX) || null;
  if (change.costItemId === null) {
    patch.cost_item_id = null;
    patch.link_kind = null;
  } else if (typeof change.costItemId === "string") {
    if (!(await costItemInGroup(c, change.costItemId)))
      return { error: "That cost line isn't in your household.", status: 400 };
    patch.cost_item_id = change.costItemId;
    patch.link_kind = "manual";
  }
  if (change.costCategory !== undefined) {
    if (change.costCategory !== null && !ownCostCategory(change.costCategory))
      return { error: "Pick a Costs category.", status: 400 };
    patch.cost_category = change.costCategory;
  }
  if (!Object.keys(patch).length)
    return { error: "Nothing to change.", status: 400 };

  const { data: saved, error } = await c.admin
    .from("bank_transactions")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  if (error || !saved)
    return { error: error?.message ?? "Couldn't save.", status: 500 };
  // A joint payment is stored once per person who reads it: the copies share
  // whether it's hidden, its line and its category. The note stays the writer's.
  const shared = Object.fromEntries(
    Object.entries(patch).filter(([k]) => k !== "note"),
  );
  if (Object.keys(shared).length)
    await c.admin
      .from("bank_transactions")
      .update(shared)
      .eq("group_id", c.groupId)
      .eq("source", row.source)
      .eq("external_id", row.external_id)
      .neq("id", id);

  // A payment given back to the rules gets whatever line they pick now; a
  // hidden or relinked payment can change a keep-in-step line's amount.
  if ("hidden" in patch || "cost_item_id" in patch) {
    const at = Date.parse((saved as BankTransaction).occurred_at);
    await applyBankLinks(c.admin, c.groupId, {
      userId: c.userId,
      since: new Date(at - 1000).toISOString(),
    });
  }
  return {
    ok: (await bankTransactionRow(c, id)) ?? (saved as BankTransaction),
  };
}

function refuseCost(
  t: BankTransaction | null,
  userId: string,
): { error: string; status: number } | null {
  if (!t) return { error: "Payment not found.", status: 404 };
  if (t.user_id !== userId) return { error: NOT_OWNER, status: 403 };
  if (t.amount_cents >= 0 || t.is_transfer)
    return { error: "Only money going out can become a cost.", status: 400 };
  return null;
}

async function previewFor(
  c: BankCaller,
  t: BankTransaction,
): Promise<MakeCostPreview> {
  const rows = await visibleBankTransactions(c.admin, {
    userId: c.userId,
    groupId: c.groupId,
    scope: scopeOf(c),
    from: new Date(Date.now() - LOOKBACK_MS).toISOString(),
  });
  const same = Array.from(
    new Map(
      rows
        .filter((r) => r.description === t.description && r.amount_cents < 0)
        .map((r) => [r.external_id, r]),
    ).values(),
  );
  // Newest first, this payment leading: a bill that changes becomes an
  // estimate at the average of the latest three.
  const amounts = [
    t.amount_cents,
    ...same
      .filter(
        (r) =>
          r.external_id !== t.external_id && r.occurred_at <= t.occurred_at,
      )
      .sort((a, b) => compareStrings(b.occurred_at, a.occurred_at))
      .map((r) => r.amount_cents),
  ];
  const estimate = bankAmountsVary(amounts);
  return {
    name: t.description,
    amountCents: bankLineAmount(amounts, estimate) ?? Math.abs(t.amount_cents),
    category: ownCostCategory(t.cost_category) ?? costCategoryFromUp(t.category),
    cadence: guessCadence(same.map((r) => r.occurred_at)),
    seen: same.length,
    estimate,
  };
}

/** What "Make it a cost" would create from this payment. */
export async function bankCostPreview(
  c: BankCaller,
  id: string,
): Promise<BankResult<MakeCostPreview>> {
  const t = await bankTransactionRow(c, id);
  const no = refuseCost(t, c.userId);
  if (no) return no;
  return { ok: await previewFor(c, t!) };
}

/**
 * Creates a cost line from one of the caller's payments and files the payment
 * under it. With linkPayee, the payee's other payments follow it as well.
 */
export async function makeCostFromPayment(
  c: BankCaller,
  id: string,
  input: { name?: string; linkPayee?: boolean; category?: CostCategory },
): Promise<
  BankResult<{ costItemId: string; name: string; transaction: BankTransaction }>
> {
  const t = await bankTransactionRow(c, id);
  const no = refuseCost(t, c.userId);
  if (no) return no;
  const plan = await previewFor(c, t!);
  const name = input.name?.trim().slice(0, 200) || plan.name;

  const { data: item, error } = await c.admin
    .from("cost_items")
    .insert({
      group_id: c.groupId,
      name,
      category: input.category ?? plan.category,
      amount: plan.amountCents,
      cadence: plan.cadence,
      is_estimate: plan.estimate,
      start_date: paymentDay(t!, await personTimeZone(c.admin, c.userId)),
      provider: t!.description,
      created_by: c.userId,
    })
    .select("id")
    .single();
  if (error || !item)
    return {
      error: `The cost couldn't be saved: ${error?.message}`,
      status: 500,
    };

  await c.admin
    .from("bank_transactions")
    // The line holds the category now, so the payment keeps none of its own.
    .update({ cost_item_id: item.id, link_kind: "manual", cost_category: null })
    .eq("group_id", c.groupId)
    .eq("source", t!.source)
    .eq("external_id", t!.external_id);
  if (input.linkPayee) {
    const linked = await setBankLinkRule(
      c,
      item.id as string,
      t!.description,
      false,
    );
    if ("error" in linked) return linked;
  }
  return {
    ok: {
      costItemId: item.id as string,
      name,
      transaction: (await bankTransactionRow(c, t!.id)) ?? t!,
    },
  };
}

async function liveCostLine(
  c: BankCaller,
  costItemId: string,
): Promise<{ id: string; name: string; category: string; bank_source?: string | null } | null> {
  const { data } = await c.admin
    .from("cost_items")
    .select("id, name, category, bank_source")
    .eq("id", costItemId)
    .eq("group_id", c.groupId)
    .eq("deleted", false)
    .maybeSingle();
  return data;
}

/**
 * Files a payment under a Costs category. A payment on its shop's own line
 * (one the bank made for that payee) moves with the whole shop: the line
 * takes the new category, as editing the line in the app does. Any other
 * payment gets a line of its own in that category, so a shared line (say
 * Groceries) keeps its other payments where they are. A payment moved on its
 * own before (cost_category) leads its line, so it moves on its own again.
 */
export async function filePaymentInCategory(
  c: BankCaller,
  id: string,
  category: CostCategory,
): Promise<
  BankResult<{ costItemId: string | null; name: string; movedLine: boolean }>
> {
  const t = await bankTransactionRow(c, id);
  const no = refuseCost(t, c.userId);
  if (no) return no;
  const l = t!.cost_item_id ? await liveCostLine(c, t!.cost_item_id) : null;
  if (ownCostCategory(t!.cost_category)) {
    const moved = await changeBankTransaction(c, id, { costCategory: l?.category === category ? null : category });
    if ("error" in moved) return moved;
    return { ok: { costItemId: l?.id ?? null, name: l?.name ?? shopName(t!.description), movedLine: false } };
  }
  if (l) {
    if (l.category === category)
      return { ok: { costItemId: l.id, name: l.name, movedLine: false } };
    if (l.bank_source) {
      const { error } = await c.admin
        .from("cost_items")
        .update({ category })
        .eq("id", l.id)
        .eq("group_id", c.groupId);
      if (error) return { error: error.message, status: 500 };
      return { ok: { costItemId: l.id, name: l.name, movedLine: true } };
    }
  }
  const made = await makeCostFromPayment(c, id, { category });
  if ("error" in made) return made;
  return {
    ok: {
      costItemId: made.ok.costItemId,
      name: made.ok.name,
      movedLine: false,
    },
  };
}

/**
 * Links a payee (words in the description) or an Up #tag to a cost line, so
 * its payments file there from now on, and re-applies every rule in the home.
 */
export async function setBankLinkRule(
  c: BankCaller,
  costItemId: string,
  rawMatch: string,
  keepAmount: boolean,
): Promise<BankResult<{ match: string }>> {
  if (!(await costItemInGroup(c, costItemId)))
    return { error: "That cost line isn't in your household.", status: 404 };
  const match = normaliseBankMatch(rawMatch);
  if (!match || match.length > 200)
    return { error: "Pick a payee or an Up tag.", status: 400 };
  const { error } = await c.admin.from("bank_links").upsert(
    {
      cost_item_id: costItemId,
      group_id: c.groupId,
      match,
      keep_amount: keepAmount,
      created_by: c.userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "cost_item_id" },
  );
  if (error) return { error: error.message, status: 500 };
  await applyBankLinks(c.admin, c.groupId);
  return { ok: { match } };
}

export async function removeBankLinkRule(
  c: BankCaller,
  costItemId: string,
): Promise<BankResult<true>> {
  if (!(await costItemInGroup(c, costItemId)))
    return { error: "That cost line isn't in your household.", status: 404 };
  const { error } = await c.admin
    .from("bank_links")
    .delete()
    .eq("cost_item_id", costItemId)
    .eq("group_id", c.groupId);
  if (error) return { error: error.message, status: 500 };
  await applyBankLinks(c.admin, c.groupId);
  return { ok: true };
}

/** The longest a rule's match may be (bank_links.match). */
const MATCH_MAX = 1000;

/**
 * Folds one cost line into another: its payees join the other line's rule,
 * its payments move there, and the line goes. For a line the bank made that
 * belongs with one made by hand, such as a water bill.
 */
export async function mergeCostLine(
  c: BankCaller,
  costItemId: string,
  intoId: string,
): Promise<BankResult<{ into: string }>> {
  if (costItemId === intoId)
    return { error: "Pick another line to merge into.", status: 400 };
  if (
    !(await costItemInGroup(c, costItemId)) ||
    !(await costItemInGroup(c, intoId))
  )
    return { error: "That cost line isn't in your household.", status: 404 };

  const rules = await bankLinkRows(c.admin, c.groupId);
  const from = rules.find((r) => r.cost_item_id === costItemId);
  const into = rules.find((r) => r.cost_item_id === intoId);
  if (from) {
    const match = into ? addBankMatch(into.match, from.match) : from.match;
    if (match && match.length > MATCH_MAX)
      return {
        error: "That line already matches too many payees.",
        status: 400,
      };
    if (match) {
      const { error } = await c.admin.from("bank_links").upsert(
        {
          cost_item_id: intoId,
          group_id: c.groupId,
          match,
          keep_amount: into?.keep_amount ?? false,
          // Joint only while both sides were; a hand-made rule fits every account.
          ...(from.joint_only !== undefined
            ? {
                joint_only: into
                  ? !!into.joint_only && !!from.joint_only
                  : !!from.joint_only,
              }
            : {}),
          // The rule's author is who its private payments answer to
          // (bankRowCountsOnLine), so words from two people make the person
          // who joined them the author, never the first one.
          created_by: into && into.created_by !== from.created_by ? c.userId : (from.created_by ?? c.userId),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "cost_item_id" },
      );
      if (error) return { error: error.message, status: 500 };
    }
    await c.admin
      .from("bank_links")
      .delete()
      .eq("cost_item_id", costItemId)
      .eq("group_id", c.groupId);
  }

  await c.admin
    .from("bank_transactions")
    .update({ cost_item_id: intoId })
    .eq("group_id", c.groupId)
    .eq("cost_item_id", costItemId);
  const { error } = await c.admin
    .from("cost_items")
    .update({ deleted: true })
    .eq("id", costItemId)
    .eq("group_id", c.groupId);
  if (error) return { error: error.message, status: 500 };
  await applyBankLinks(c.admin, c.groupId);
  return { ok: { into: intoId } };
}

type ShopRow = Pick<
  BankTransaction,
  | "id"
  | "user_id"
  | "source"
  | "external_id"
  | "account_id"
  | "account_name"
  | "description"
  | "amount_cents"
  | "occurred_at"
  | "is_transfer"
  | "cost_item_id"
  | "cost_category"
>;

/**
 * The household's payments at one shop (the payee as the bank shows it) over
 * the last year or so, as far as the caller may see them: their own, and the
 * ones other people share with them (bank_feed_settings visibility).
 */
async function shopRows(c: BankCaller, vendor: string): Promise<ShopRow[]> {
  const key = squashVendor(vendor.replace(/[\\\s]+$/, ""));
  const sharing = await bankSharing(c.admin, c.userId, c.groupId);
  const since = new Date(Date.now() - LOOKBACK_MS).toISOString();
  const { data } = await readAllRows<ShopRow>(
    () =>
      c.admin
        .from("bank_transactions")
        .select(
          "id, user_id, source, external_id, account_id, account_name, description, amount_cents, occurred_at, is_transfer, cost_item_id, cost_category",
        )
        .eq("group_id", c.groupId)
        .eq("is_transfer", false)
        .gte("occurred_at", since),
    { by: "occurred_at", descending: true },
  );
  return (data ?? []).filter(
    (r) =>
      bankRowVisible(r, sharing, scopeOf(c)) &&
      squashVendor(r.description.replace(/[\\\s]+$/, "")) === key,
  );
}

/**
 * Moves a shop to a Costs category: its payments now and later. A shop with
 * a line of its own (one the bank made for it, or one named after it) moves
 * that line, as editing the line does. A shop whose payments sit on a shared
 * line (say a weekly Groceries line) keeps them there and gives each payment
 * the category instead. A shop with no line gets one the way the bank's own
 * filing makes them (bank_source, a one-off that only remembers its
 * category), with a rule so its later payments land there too. Categories
 * picked for single payments at the shop go, so the whole shop reads one way.
 */
export async function moveShopToCategory(
  c: BankCaller,
  vendor: string,
  category: CostCategory,
): Promise<BankResult<{ costItemId: string | null; ids: string[] }>> {
  if (!ownCostCategory(category))
    return { error: "Pick a Costs category.", status: 400 };
  const name = vendor.replace(/[\\\s]+$/, "").trim();
  if (!name) return { error: "Pick a shop.", status: 400 };
  const key = squashVendor(name);
  const rows = await shopRows(c, name);

  const { data: lineData } = await c.admin
    .from("cost_items")
    .select("id, name, provider, bank_source, deleted")
    .eq("group_id", c.groupId)
    .eq("deleted", false);
  const lines = (lineData ?? []) as {
    id: string;
    name: string;
    provider: string | null;
    bank_source?: string | null;
  }[];
  const named = (l: (typeof lines)[number]) =>
    squashVendor(l.name) === key || squashVendor(l.provider ?? "") === key;
  const filedOn = new Set(rows.map((r) => r.cost_item_id).filter((id): id is string => !!id));
  const own =
    lines.find((l) => filedOn.has(l.id) && (l.bank_source || named(l))) ??
    lines.find((l) => l.bank_source && named(l));
  const shared = rows.filter((r) => r.cost_item_id && r.cost_item_id !== own?.id);

  let costItemId: string | null = own?.id ?? null;
  if (own) {
    const { error } = await c.admin
      .from("cost_items")
      .update({ category })
      .eq("id", own.id)
      .eq("group_id", c.groupId);
    if (error) return { error: error.message, status: 500 };
  } else if (!shared.length) {
    const latest = rows.find((r) => r.amount_cents < 0);
    const dated = latest ?? rows[0];
    const { data: made, error } = await c.admin
      .from("cost_items")
      .insert({
        group_id: c.groupId,
        name: name.slice(0, 200),
        category,
        amount: latest ? Math.abs(latest.amount_cents) : 0,
        cadence: "one_off",
        is_estimate: true,
        start_date: dated ? paymentDay(dated, await personTimeZone(c.admin, dated.user_id)) : null,
        provider: name.slice(0, 200),
        bank_source: "up",
        created_by: c.userId,
      })
      .select("id")
      .single();
    if (error || !made)
      return { error: `The shop couldn't be moved: ${error?.message}`, status: 500 };
    costItemId = made.id as string;
    const match = normaliseBankMatch(name);
    if (match && match.length >= 4) {
      const linked = await setBankLinkRule(c, costItemId, match, false);
      if ("error" in linked) return linked;
    } else if (rows.length) {
      await c.admin
        .from("bank_transactions")
        .update({ cost_item_id: costItemId, link_kind: "manual" })
        .in("id", rows.map((r) => r.id));
    }
  }

  // Payments on a shared line take the category one by one; the rest follow the shop's line.
  const sharedIds = shared.map((r) => r.id);
  const restIds = rows.filter((r) => !sharedIds.includes(r.id) && r.cost_category).map((r) => r.id);
  for (let i = 0; i < sharedIds.length; i += 500)
    await c.admin.from("bank_transactions").update({ cost_category: category }).in("id", sharedIds.slice(i, i + 500));
  for (let i = 0; i < restIds.length; i += 500)
    await c.admin.from("bank_transactions").update({ cost_category: null }).in("id", restIds.slice(i, i + 500));
  return { ok: { costItemId, ids: rows.map((r) => r.id) } };
}

/**
 * Hides or shows the caller's own payments at a shop between two instants
 * (a month on their device). A joint payment's other copies follow it.
 */
export async function hideShopPayments(
  c: BankCaller,
  input: { vendor: string; from: string; to: string } | { ids: string[] },
  hidden: boolean,
): Promise<BankResult<{ costItemId: null; ids: string[] }>> {
  let mine: Pick<ShopRow, "id" | "user_id" | "source" | "external_id" | "occurred_at">[];
  if ("ids" in input) {
    const { data } = await c.admin
      .from("bank_transactions")
      .select("id, user_id, source, external_id, occurred_at")
      .eq("group_id", c.groupId)
      .in("id", input.ids.slice(0, 500));
    mine = (data ?? []) as typeof mine;
  } else {
    const from = Date.parse(input.from);
    const to = Date.parse(input.to);
    if (!Number.isFinite(from) || !Number.isFinite(to))
      return { error: "Pick a month.", status: 400 };
    mine = (await shopRows(c, input.vendor)).filter((r) => {
      const at = Date.parse(r.occurred_at);
      return at >= from && at < to;
    });
  }
  mine = mine.filter((r) => r.user_id === c.userId);
  if (!mine.length)
    return { error: "Only the person who connected the account can hide its payments.", status: 403 };
  // A joint payment's copies share its source and the bank's id for it.
  const bySource = new Map<string, Set<string>>();
  for (const r of mine) {
    const ids = bySource.get(r.source) ?? new Set<string>();
    ids.add(r.external_id);
    bySource.set(r.source, ids);
  }
  const changedIds: string[] = [];
  for (const [source, externals] of bySource) {
    const { data: changed, error } = await c.admin
      .from("bank_transactions")
      .update({ hidden, updated_at: new Date().toISOString() })
      .eq("group_id", c.groupId)
      .eq("source", source)
      .in("external_id", [...externals])
      .select("id");
    if (error) return { error: error.message, status: 500 };
    changedIds.push(...((changed ?? []) as { id: string }[]).map((r) => r.id));
  }
  await applyBankLinks(c.admin, c.groupId, { userId: c.userId });
  return { ok: { costItemId: null, ids: changedIds } };
}
