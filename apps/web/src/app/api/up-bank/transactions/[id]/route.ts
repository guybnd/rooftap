import { bankTransactionView, ownCostCategory } from "@homeup/core";
import { changeBankTransaction, type BankTransactionChange } from "@/lib/bank-actions";
import { refuse } from "@/lib/api-route";
import { bankRoute } from "@/lib/up-bank";

// Up Bank connector: change one of your own transactions. Hide it from
// spending, add a note, or file it under a cost line by hand (costItemId), or
// give it back to the link rules (costItemId: null), or give it a Costs
// category of its own (costCategory; null follows its line again). People who only see a
// transaction because its owner shares theirs can't change it.

export const PATCH = bankRoute<{ id: string }>(async (req) => {
  const { id } = req.params;
  const body = await req.json<{ hidden?: unknown; note?: unknown; costItemId?: unknown; costCategory?: unknown }>();
  const change: BankTransactionChange = {};
  if (typeof body.hidden === "boolean") change.hidden = body.hidden;
  if (body.note === null || typeof body.note === "string") change.note = body.note;
  if (body.costItemId === null || typeof body.costItemId === "string") change.costItemId = body.costItemId;
  if (body.costCategory === null) change.costCategory = null;
  else if (typeof body.costCategory === "string") {
    const category = ownCostCategory(body.costCategory);
    if (!category) return refuse(400, "Pick a Costs category.");
    change.costCategory = category;
  }
  const result = await changeBankTransaction(req, id, change);
  if ("error" in result) return refuse(result.status, result.error);
  return bankTransactionView(result.ok, req.userId);
});
