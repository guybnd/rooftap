import { bankTransactionView } from "@homeup/core";
import { bankCostPreview, makeCostFromPayment } from "@/lib/bank-actions";
import { refuse } from "@/lib/api-route";
import { bankRoute } from "@/lib/up-bank";

// Up Bank connector: "Make it a cost". GET shows what the new cost line would
// be: the payee's name, this payment's amount, a category from Up's, and how
// often from the payee's past payments. POST creates the line, files this
// payment under it by hand, and with linkPayee links the payee's other
// payments to it as well. Only the person who connected the account can do
// this for its payments.

export const GET = bankRoute<{ id: string }>(async (req) => {
  const { id } = req.params;
  const result = await bankCostPreview(req, id);
  if ("error" in result) return refuse(result.status, result.error);
  return result.ok;
});

export const POST = bankRoute<{ id: string }>(async (req) => {
  const { id } = req.params;
  const body = await req.json<{ name?: unknown; linkPayee?: unknown }>();
  const result = await makeCostFromPayment(req, id, {
    name: typeof body.name === "string" ? body.name : undefined,
    linkPayee: body.linkPayee === true,
  });
  if ("error" in result) return refuse(result.status, result.error);
  return { costItemId: result.ok.costItemId, transaction: bankTransactionView(result.ok.transaction, req.userId) };
});
