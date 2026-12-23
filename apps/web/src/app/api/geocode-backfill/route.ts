import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { LOOKUPS_PER_MINUTE, lookupRefusal } from "@/lib/limits";
import { getSessionUser } from "@/lib/supabase/session";
import { requireModules } from "@/lib/server-modules";
import { geocodeAddress } from "@/lib/gateways/maps";

export async function POST() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const off = await requireModules(user.id, "search");
  if (off) return off;
  const supabase = await createClient();

  const { data: apartments, error } = await supabase
    .from("apartments")
    .select("id, address, suburb")
    .is("lat", null);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // The most this person may look up right now; the rest waits for the next
  // press. In a new order each time, so addresses that are never found don't
  // keep the others waiting.
  const due = (apartments ?? [])
    .map((apt) => ({ apt, at: Math.random() }))
    .sort((a, b) => a.at - b.at)
    .slice(0, LOOKUPS_PER_MINUTE / 2)
    .map(({ apt }) => apt);
  const refused = await lookupRefusal(user.id, due.length);
  if (refused) return refused;

  let updated = 0;
  let failed = 0;

  for (const apt of due) {
    const coords = await geocodeAddress(apt.address, apt.suburb);
    if (coords) {
      await supabase
        .from("apartments")
        .update({ lat: coords.lat, lng: coords.lng })
        .eq("id", apt.id);
      updated++;
    } else {
      failed++;
    }
  }

  return NextResponse.json({ total: apartments?.length ?? 0, updated, failed });
}
