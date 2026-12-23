import { summariseSpending } from "@homeup/core";
import { bankRoute, visibleBankTransactions } from "@/lib/up-bank";
import { refuse } from "@/lib/api-route";

// Up Bank connector: one month of spending for the Costs card. The month runs
// in the device's local time, so the app sends its edges as instants. The
// caller sees their own transactions and those of people who share theirs.

const MAX_RANGE_MS = 32 * 86_400_000;

export const GET = bankRoute(async (req) => {
  const month = req.query.get("month") ?? "";
  const from = Date.parse(req.query.get("from") ?? "");
  const to = Date.parse(req.query.get("to") ?? "");
  if (!/^\d{4}-\d{2}(-01)?$/.test(month) || !Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > MAX_RANGE_MS) {
    return refuse(400, "Send a month with its start and end.");
  }
  const rows = await visibleBankTransactions(req.admin, {
    userId: req.userId,
    groupId: req.groupId,
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    scope: "all",
  });
  return summariseSpending(rows, month);
});
