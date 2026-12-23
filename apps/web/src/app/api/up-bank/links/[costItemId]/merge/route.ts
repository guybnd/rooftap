import { mergeCostLine } from "@/lib/bank-actions";
import { refuse } from "@/lib/api-route";
import { bankRoute } from "@/lib/up-bank";

// Up Bank connector: merges one cost line into another ({ into }). The line's
// payees join the other line's rule, its payments move over and the line
// goes (core cost-categories.ts says which lines the apps offer).

export const POST = bankRoute<{ costItemId: string }>(async (req) => {
  const { costItemId } = req.params;
  const body = await req.json<{ into?: unknown }>();
  if (typeof body.into !== "string") return refuse(400, "Pick a line to merge into.");
  const result = await mergeCostLine(req, costItemId, body.into);
  if ("error" in result) return refuse(result.status, result.error);
  return result.ok;
});
