import {
  CSV_IMPORT_MAX_ROWS,
  csvAccountId,
  csvBankConnector,
  csvDateSpan,
  csvTransactionIds,
  householdCurrency,
  isBankShareMode,
  readAllRows,
  type BankAccountRow,
  type BankImportInput,
  type BankImportResult,
  type BankImportSettings,
  type BankImportStatus,
  type BankTransaction,
  type CsvTransaction,
  type ImportedAccount,
  formatNumber,
} from "@homeup/core";
import { saveBankAccounts, saveBankTransactions } from "@/lib/connectors/bank-feed";
import { bankRoute, applyBankLinks, saveBankFeedSettings, shareModeOf, upConnectionRow } from "@/lib/up-bank";
import { refuse } from "@/lib/api-route";

// Bank statement import (connector 'csv-bank', .docs/connectors.md):
// Settings > Connectors > Bank statement. The app reads the CSV on the device
// and sends the payments it found; this saves them for the caller through the
// shared bank feed path, as source 'csv', into an account named by the
// caller. Each person's imports are their own, like an Up connection: nobody
// else can list, change or remove them, and the household sees them only as
// the person's sharing choice allows. GET lists the caller's imported
// accounts and sharing, POST imports, PUT changes sharing, DELETE removes an
// account and its payments.

const SOURCE = csvBankConnector.source;

type ImportCaller = { admin: Parameters<typeof upConnectionRow>[0]; userId: string };

/** How many payments an account holds and the days they span, counted by the database: a file can hold more than one read returns. */
async function accountSpan(req: ImportCaller, accountId: string): Promise<Pick<ImportedAccount, "count" | "from" | "to">> {
  const edge = (ascending: boolean) =>
    req.admin
      .from("bank_transactions")
      .select("occurred_at", ascending ? { count: "exact" } : undefined)
      .eq("user_id", req.userId)
      .eq("source", SOURCE)
      .eq("account_id", accountId)
      .order("occurred_at", { ascending })
      .limit(1);
  const [first, last] = await Promise.all([edge(true), edge(false)]);
  const day = (rows: { occurred_at: string }[] | null) => rows?.[0]?.occurred_at.slice(0, 10) ?? null;
  return { count: first.count ?? 0, from: day(first.data), to: day(last.data) };
}

async function importStatus(req: ImportCaller): Promise<BankImportStatus> {
  const [{ data: accounts }, { data: settings }, up] = await Promise.all([
    req.admin.from("bank_accounts").select("external_id, name, ownership, updated_at").eq("user_id", req.userId).eq("source", SOURCE).order("created_at"),
    req.admin.from("bank_feed_settings").select("share_mode, auto_costs").eq("user_id", req.userId).maybeSingle(),
    upConnectionRow(req.admin, req.userId),
  ]);
  const list: ImportedAccount[] = await Promise.all(
    ((accounts ?? []) as { external_id: string; name: string; ownership: string; updated_at: string }[]).map(async (a) => ({
      id: a.external_id,
      name: a.name,
      joint: a.ownership === "JOINT",
      ...(await accountSpan(req, a.external_id)),
      updatedAt: a.updated_at,
    })),
  );
  const mode = settings?.share_mode;
  return {
    accounts: list,
    shareMode: up ? shareModeOf(up) : isBankShareMode(mode) ? mode : "none",
    autoCosts: up?.auto_costs ?? settings?.auto_costs ?? false,
    upConnected: !!up,
  };
}

export const GET = bankRoute(async (req) => {
  return await importStatus(req);
});

function validRow(t: unknown): t is CsvTransaction {
  if (!t || typeof t !== "object") return false;
  const r = t as Record<string, unknown>;
  return (
    typeof r.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
    Number.isFinite(Date.parse(`${r.date}T00:00:00Z`)) &&
    typeof r.description === "string" &&
    r.description.trim().length > 0 &&
    r.description.length <= 500 &&
    Number.isSafeInteger(r.amountCents) &&
    (r.balanceCents === null || r.balanceCents === undefined || Number.isSafeInteger(r.balanceCents))
  );
}

export const POST = bankRoute(async (req) => {
  const body = await req.jsonOrNull<BankImportInput>();
  const name = typeof body?.accountName === "string" ? body.accountName.replace(/\s+/g, " ").trim() : "";
  if (!name || name.length > 60) return refuse(400, "Give the account a name of up to 60 characters.");
  if (typeof body?.joint !== "boolean") return refuse(400, "Say whether it is a joint account.");
  const list = Array.isArray(body.transactions) ? body.transactions : [];
  if (!list.length) return refuse(400, "There are no payments in that file.");
  if (list.length > CSV_IMPORT_MAX_ROWS) {
    return refuse(400, `One file can have up to ${formatNumber(CSV_IMPORT_MAX_ROWS)} payments. Export a shorter stretch.`);
  }
  if (!list.every(validRow)) return refuse(400, "Some payments in that file couldn't be read.");

  const accountId = csvAccountId(name);
  const { data: group } = await req.admin.from("groups").select("region, currency").eq("id", req.groupId).maybeSingle();
  const currency = householdCurrency(group as { region?: string | null; currency?: string | null } | null);
  const ids = csvTransactionIds(accountId, list);
  // The latest payment that carries a balance gives the account's balance.
  const latest = list.reduce<CsvTransaction | null>(
    (best, t) => (t.balanceCents !== null && t.balanceCents !== undefined && (!best || t.date >= best.date) ? t : best),
    null,
  );
  const account: BankAccountRow = {
    user_id: req.userId,
    group_id: req.groupId,
    source: SOURCE,
    external_id: accountId,
    name,
    account_type: "TRANSACTIONAL",
    ownership: body.joint ? "JOINT" : "INDIVIDUAL",
    balance_cents: latest?.balanceCents ?? 0,
    currency,
    has_balance: !!latest,
  };
  await saveBankAccounts(req.admin, { userId: req.userId }, SOURCE, [account]);

  const { data: known } = await readAllRows<{ external_id: string }>(() =>
    req.admin.from("bank_transactions").select("id, external_id").eq("user_id", req.userId).eq("source", SOURCE).eq("account_id", accountId),
  );
  const seen = new Set((known ?? []).map((r) => r.external_id));
  const rows: Omit<BankTransaction, "id">[] = list.map((t, i) => ({
    group_id: req.groupId,
    user_id: req.userId,
    source: SOURCE,
    external_id: ids[i],
    account_id: accountId,
    account_name: name,
    description: t.description.trim(),
    message: null,
    amount_cents: t.amountCents,
    currency,
    category: null,
    parent_category: null,
    status: "SETTLED",
    is_transfer: false,
    // Midday UTC keeps the payment on its own date in every time zone Costs groups by.
    occurred_at: `${t.date}T12:00:00.000Z`,
    settled_at: `${t.date}T12:00:00.000Z`,
  }));
  const error = await saveBankTransactions(req.admin, rows);
  if (error) return refuse(500, `The payments couldn't be saved: ${error}`);

  const span = csvDateSpan(list);
  try {
    await applyBankLinks(req.admin, req.groupId, { userId: req.userId, since: span ? `${span.from}T00:00:00.000Z` : undefined });
  } catch (err) {
    console.warn("[bank-import] links not applied", err instanceof Error ? err.message : err);
  }
  const existing = ids.filter((id) => seen.has(id)).length;
  const result: BankImportResult = { status: await importStatus(req), added: ids.length - existing, existing };
  return result;
});

export const PUT = bankRoute(async (req) => {
  const body = await req.json<BankImportSettings>();
  if (body.shareMode !== undefined && !isBankShareMode(body.shareMode)) {
    return refuse(400, "Share nothing, joint accounts or everything.");
  }
  if (body.autoCosts !== undefined && typeof body.autoCosts !== "boolean") {
    return refuse(400, "Filing payments as costs is on or off.");
  }
  const error = await saveBankFeedSettings(req.admin, req, { shareMode: body.shareMode, autoCosts: body.autoCosts }, { up: true });
  if (error) return refuse(500, "Could not save that.");
  if (body.autoCosts === true) await applyBankLinks(req.admin, req.groupId);
  return await importStatus(req);
});

export const DELETE = bankRoute(async (req) => {
  const accountId = req.query.get("account") ?? "";
  if (!accountId) return refuse(400, "Say which account to remove.");
  const { error } = await req.admin
    .from("bank_transactions")
    .delete()
    .eq("user_id", req.userId)
    .eq("source", SOURCE)
    .eq("account_id", accountId);
  if (error) return refuse(500, error.message);
  await req.admin.from("bank_accounts").delete().eq("user_id", req.userId).eq("source", SOURCE).eq("external_id", accountId);
  return await importStatus(req);
});
