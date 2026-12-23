import { after } from "next/server";
import { isKeptFrom, type ShopperPick } from "@homeup/core";
import { runLookup } from "@/lib/shopper/lookup";
import { readRun, watchPick } from "@/lib/shopper/scout";
import { errorText, refuse } from "@/lib/api-route";
import { shopperRoute } from "@/lib/shopper/route-helpers";

// HOUP-435: act on a Scout pick. `watch` puts it on the household's
// watchlist (linked to its run) and answers at once. The first price check
// runs after the response: it calls every price source and can take most of
// a minute, and the item page shows the offers when the check lands. Picks
// are written by the server only, which is why this goes through the API
// rather than sync.
export const maxDuration = 60;

export const POST = shopperRoute<{ id: string }>({ onError: (err) => refuse(500, errorText(err, "Could not watch it.")) }, async (req) => {
  const { id } = req.params;
  const { action } = await req.json<{ action?: string }>();
  if (action !== "watch") return refuse(400, "Unknown action");

  const { data } = await req.admin.from("shopper_picks").select("*").eq("id", id).eq("deleted", false).maybeSingle();
  const pick = data as ShopperPick | null;
  if (!pick || pick.group_id !== req.group.id) return refuse(404, "Not found");
  const { search } = await readRun(req.admin, pick.search_id);
  if (!search || isKeptFrom(search, req.userId)) return refuse(404, "Not found");
  const want = await watchPick(req.admin, pick, search, req.userId);
  // A failed first check is fine: the daily refresh picks it up.
  const check = () => runLookup(req.admin, want, req.group).catch((err) => console.warn("[scout] first check failed", err instanceof Error ? err.message : err));
  after(check);
  return { want };
});
