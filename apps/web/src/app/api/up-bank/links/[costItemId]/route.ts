import { linkedPayments, type CostBankDetail } from "@homeup/core";
import { costItemInGroup, removeBankLinkRule, setBankLinkRule } from "@/lib/bank-actions";
import { bankRoute, bankLinkRows, visibleBankTransactions, type BankCaller } from "@/lib/up-bank";
import { refuse } from "@/lib/api-route";

// Up Bank connector: one cost line's link to bank payments. GET reads the
// rule and the latest linked payments the caller can see; PUT sets the rule
// ({ match, keepAmount }); DELETE removes it. Changing a rule re-applies every
// rule in the household, so payments move to the right line straight away.

const LOOKBACK_MS = 400 * 86_400_000;

async function detail(req: BankCaller, costItemId: string): Promise<CostBankDetail> {
  const [rules, rows, line] = await Promise.all([
    bankLinkRows(req.admin, req.groupId),
    visibleBankTransactions(req.admin, {
      userId: req.userId,
      groupId: req.groupId,
      from: new Date(Date.now() - LOOKBACK_MS).toISOString(),
      to: new Date(Date.now() + 86_400_000).toISOString(),
      scope: "all",
      limit: 5000,
    }),
    req.admin.from("cost_items").select("amount, is_estimate").eq("id", costItemId).maybeSingle(),
  ]);
  const rule = rules.find((r) => r.cost_item_id === costItemId);
  return {
    rule: rule ? { match: rule.match, keepAmount: rule.keep_amount } : null,
    payments: linkedPayments(rows, costItemId),
    amountCents: (line.data as { amount: number } | null)?.amount ?? undefined,
    estimate: (line.data as { is_estimate: boolean } | null)?.is_estimate ?? undefined,
  };
}

export const GET = bankRoute<{ costItemId: string }>(async (req) => {
  const { costItemId } = req.params;
  if (!(await costItemInGroup(req, costItemId))) return refuse(404, "Not found");
  return await detail(req, costItemId);
});

export const PUT = bankRoute<{ costItemId: string }>(async (req) => {
  const { costItemId } = req.params;
  const body = await req.json<{ match?: unknown; keepAmount?: unknown }>();
  const result = await setBankLinkRule(req, costItemId, typeof body.match === "string" ? body.match : "", body.keepAmount === true);
  if ("error" in result) return refuse(result.status, result.error);
  return await detail(req, costItemId);
});

export const DELETE = bankRoute<{ costItemId: string }>(async (req) => {
  const { costItemId } = req.params;
  const result = await removeBankLinkRule(req, costItemId);
  if ("error" in result) return refuse(result.status, result.error);
  return await detail(req, costItemId);
});
