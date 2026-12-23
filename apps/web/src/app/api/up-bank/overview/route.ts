import { timeZoneOrDefault, RECENT_DAYS_BACK, actualsSinceOf, costActuals, costBankLinks, dayRows, ledgerRows, summariseAccounts, summariseSpending, type PaymentClock, type UpOverview } from "@homeup/core";
import { bankRoute, bankLinkRows, visibleBankAccounts, visibleBankTransactions } from "@/lib/up-bank";
import { refuse } from "@/lib/api-route";

// Up Bank connector: what the Costs screen shows. One month of spending (the
// month runs in the device's local time, so the app sends its edges as
// instants), the balances of the accounts the caller may see, and each linked
// cost line's latest payment and what each line was really paid per month
// this year. The caller sees their own data and that of people who share
// theirs.

const MAX_RANGE_MS = 32 * 86_400_000;
/** How far back a cost line's latest linked payment is looked for. */
const LINK_LOOKBACK_MS = 120 * 86_400_000;

export const GET = bankRoute(async (req) => {
  const month = req.query.get("month") ?? "";
  const from = Date.parse(req.query.get("from") ?? "");
  const to = Date.parse(req.query.get("to") ?? "");
  // Whose spending and accounts: what the household shares, or all of the
  // caller's own. Cost-line links always read everything the caller may see.
  // Apps before 'connectors.up-bank-sharing' send no scope and get both.
  const raw = req.query.get("scope");
  const scope = raw === "mine" || raw === "household" ? raw : null;
  // The device's time zone, so payments land in its days and months. Apps
  // that don't send its name send minutes from UTC, right for today only.
  const zone = req.query.get("zone");
  const tzRaw = Number(req.query.get("tz"));
  const tz = Number.isFinite(tzRaw) && Math.abs(tzRaw) <= 14 * 60 ? tzRaw : 0;
  const clock: PaymentClock = zone && timeZoneOrDefault(zone) === zone ? zone : tz;
  if (!/^\d{4}-\d{2}(-01)?$/.test(month) || !Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > MAX_RANGE_MS) {
    return refuse(400, "Send a month with its start and end.");
  }
  const now = Date.now();
  const [monthRows, recentRows, accounts, rules] = await Promise.all([
    visibleBankTransactions(req.admin, {
      userId: req.userId,
      groupId: req.groupId,
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
      scope: scope ?? "all",
    }),
    visibleBankTransactions(req.admin, {
      userId: req.userId,
      groupId: req.groupId,
      // The last 13 months for the chart and the actuals, and at least the link lookback.
      from: new Date(Math.min(now - LINK_LOOKBACK_MS, new Date(new Date(now).getFullYear(), new Date(now).getMonth() - 12, 1).getTime())).toISOString(),
      to: new Date(now + 86_400_000).toISOString(),
      // The same accounts as the month, so a line's payments match its category.
      scope: scope ?? "all",
    }),
    visibleBankAccounts(req.admin, req.userId, req.groupId, scope ?? "all"),
    bankLinkRows(req.admin, req.groupId),
  ]);
  const body: UpOverview = {
    ...summariseSpending(monthRows, month),
    ...summariseAccounts(accounts),
    links: costBankLinks(recentRows, rules, clock),
    actuals: costActuals(recentRows, clock),
    actualsSince: actualsSinceOf(recentRows, clock),
    ledger: ledgerRows(recentRows, clock),
    days: dayRows(recentRows, new Date(now - RECENT_DAYS_BACK * 86_400_000).toISOString(), clock),
    ...(scope ? { scope } : {}),
  };
  return body;
});
