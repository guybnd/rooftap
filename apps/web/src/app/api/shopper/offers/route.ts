import { addManualOffer } from "@/lib/shopper/lookup";
import { errorText, refuse } from "@/lib/api-route";
import { wantRoute } from "@/lib/shopper/route-helpers";

// HOUP-434: a price the household found themselves ("$1,795 at JB Hi-Fi").
// Stored as a `manual` offer, so it counts toward the best price and the
// price history like any source's, and works with no source configured.
export const POST = wantRoute({ wantId: async ({ json }) => (await json()).wantId, onError: (err) => refuse(500, errorText(err, "Could not save")) }, async (req) => {
  const body = await req.json<{
    store?: string;
    price_cents?: number;
    url?: string | null;
    in_stock?: boolean | null;
  }>();
  if (!body.store?.trim() || !Number.isInteger(body.price_cents) || (body.price_cents ?? 0) <= 0) {
    return refuse(400, "wantId, store and a positive price_cents are required");
  }
  await addManualOffer(req.admin, req.want, req.group, {
    store: body.store.slice(0, 120),
    price_cents: body.price_cents!,
    url: body.url ?? null,
    in_stock: body.in_stock ?? null,
  });
  return { ok: true };
});

// Removes one manual offer (source offers are replaced by the next check).
export const DELETE = wantRoute({ wantId: async ({ query }) => query.get("wantId") }, async (req) => {
  const offerId = req.query.get("offerId");
  if (!offerId) return refuse(400, "wantId and offerId are required");
  await req.admin
    .from("shopper_offers")
    .update({ deleted: true })
    .eq("id", offerId)
    .eq("want_id", req.want.id)
    .eq("source_id", "manual");
  return { ok: true };
});
