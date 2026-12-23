import { applicableManifests, householdDisabledSources, sourceContext } from "@/lib/shopper/lookup";
import { refuse } from "@/lib/api-route";
import { shopperRoute } from "@/lib/shopper/route-helpers";

// HOUP-434: the sources that apply to the caller's household, so the apps can
// credit them under every price and say when none can search for prices.
// HOUP-437: each carries `enabled`, the household's Settings > Shopper
// switch, and PUT flips one. Switched-off sources stay listed here so they
// can be switched back on; the lookup leaves them out.
export const GET = shopperRoute({}, async (req) => {
  const off = householdDisabledSources(req.group);
  const manifests = await applicableManifests(sourceContext(req.group));
  return {
    sources: manifests.map((m) => ({
      id: m.id,
      name: m.name,
      capabilities: m.capabilities,
      attribution: m.attribution,
      homepage: m.homepage,
      enabled: !off.has(m.id),
    })),
  };
});

export const PUT = shopperRoute({}, async (req) => {
  const body = await req.jsonOrNull<{ id?: unknown; enabled?: unknown }>();
  const id = typeof body?.id === "string" ? body.id : null;
  if (!id || typeof body?.enabled !== "boolean") {
    return refuse(400, "Send a source id and enabled true or false.");
  }
  const manifests = await applicableManifests(sourceContext(req.group));
  if (!manifests.some((m) => m.id === id)) return refuse(404, "Not found");

  const off = householdDisabledSources(req.group);
  if (body.enabled) off.delete(id);
  else off.add(id);
  const { error } = await req.admin
    .from("groups")
    .update({ shopper_disabled_sources: Array.from(off).sort() })
    .eq("id", req.group.id);
  if (error) return refuse(500, "Could not save that.");
  return { ok: true };
});
