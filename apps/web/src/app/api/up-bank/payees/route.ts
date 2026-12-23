import { bankPayees, CATEGORY_META, type CostCategory } from "@homeup/core";
import { bankRoute, visibleBankTransactions } from "@/lib/up-bank";

// Up Bank connector: payees and Up tags from the caller's recent payments,
// to link a cost line to. Ones Up files under a category that fits the line
// come first.

const LOOKBACK_MS = 180 * 86_400_000;

export const GET = bankRoute(async (req) => {
  const raw = req.query.get("category");
  const category = raw && raw in CATEGORY_META ? (raw as CostCategory) : null;
  const query = (req.query.get("q") ?? "").slice(0, 100);
  const now = Date.now();
  const rows = await visibleBankTransactions(req.admin, {
    userId: req.userId,
    groupId: req.groupId,
    from: new Date(now - LOOKBACK_MS).toISOString(),
    to: new Date(now + 86_400_000).toISOString(),
    scope: "all",
    limit: 5000,
  });
  return bankPayees(rows, { category, query });
});
