import type { SupabaseClient } from "@supabase/supabase-js";
import { localDateTime, timeZoneOrDefault } from "@homeup/core";

// Whose day it is, on the server: the person's saved time zone, so "today",
// "tonight" and clock times are theirs and not the server's.

/** The person's time zone (Settings), or the default when none is saved. */
export async function personTimeZone(admin: SupabaseClient, userId: string): Promise<string> {
  const { data } = await admin.from("user_settings").select("timezone").eq("user_id", userId).maybeSingle();
  return timeZoneOrDefault(data?.timezone as string | null | undefined);
}

/** Several people's time zones in one read. */
export async function peopleTimeZones(admin: SupabaseClient, userIds: readonly string[]): Promise<(userId: string | null | undefined) => string> {
  const ids = [...new Set(userIds)];
  const { data } = ids.length ? await admin.from("user_settings").select("user_id, timezone").in("user_id", ids) : { data: [] };
  const zones = new Map((data ?? []).map((r) => [r.user_id as string, r.timezone as string | null]));
  return (userId) => timeZoneOrDefault(userId ? zones.get(userId) : null);
}

/** Today's date where the person is. */
export function todayIn(timeZone: string, now = new Date()): string {
  return localDateTime(now.toISOString(), timeZone).date;
}
