import { createClient } from "@/lib/supabase/server";
import { refuse, sessionRoute } from "@/lib/api-route";

export const POST = sessionRoute({ modules: ["search"] }, async ({ json }) => {
  const supabase = await createClient();
  const { updates } = await json<{ updates?: { id: string; nearest_supermarket_m: number | null; nearest_transport_m: number | null }[] }>();

  if (!Array.isArray(updates) || updates.length === 0) {
    return refuse(400, "updates array required");
  }

  let updated = 0;
  for (const u of updates) {
    const { error } = await supabase
      .from("apartments")
      .update({
        nearest_supermarket_m: u.nearest_supermarket_m,
        nearest_transport_m: u.nearest_transport_m,
      })
      .eq("id", u.id);
    if (!error) updated++;
  }

  return { updated, total: updates.length };
});

export const GET = sessionRoute({ modules: ["search"] }, async () => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("apartments")
    .select("id, lat, lng")
    .not("lat", "is", null)
    .not("lng", "is", null)
    .is("nearest_supermarket_m", null);

  if (error) {
    return refuse(500, error.message);
  }

  return { apartments: data };
});
