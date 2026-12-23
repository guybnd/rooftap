import { findDeals } from "@/lib/shopper/lookup";
import { wantRoute } from "@/lib/shopper/route-helpers";

// HOUP-434: community and retailer deals matching a want, from every deals
// source that applies (OzBargain in Australia). Not stored: deals come and go
// faster than a daily check, so the detail screen asks when it opens.
export const GET = wantRoute({ wantId: async ({ query }) => query.get("wantId") }, async (req) => {
  return { deals: await findDeals(req.want, req.group) };
});
