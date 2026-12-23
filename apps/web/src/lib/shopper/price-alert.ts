import type { SupabaseClient } from "@supabase/supabase-js";
import { priceAlertsOn, targetAlert, targetAlertPerson, targetAlertText, type ShopperWant } from "@homeup/core";
import { sendPushToUsers } from "@/lib/push";

// The push for a watched price that dropped to its target. The daily price
// check and a check someone starts both come through here (lookup.ts).

/**
 * Tells the person who set the target, once per drop. The told price is
 * claimed on the row first, so two checks at the same moment send one push.
 */
export async function sendTargetAlert(
  admin: SupabaseClient,
  before: ShopperWant,
  after: ShopperWant,
  currency: string,
  push: typeof sendPushToUsers = sendPushToUsers,
): Promise<void> {
  if (after.deleted || after.status !== "watching") return;
  const step = targetAlert(before, after);
  if (step === "reset") {
    await admin.from("shopper_wants").update({ target_notified_cents: null }).eq("id", after.id);
    return;
  }
  if (step !== "send") return;
  const { data: claimed } = await admin
    .from("shopper_wants")
    .update({ target_notified_cents: after.best_cents })
    .eq("id", after.id)
    .is("target_notified_cents", null)
    .select("id");
  if (!claimed?.length) return;

  const person = targetAlertPerson(after);
  if (!person) return;
  const [{ data: member }, { data: settings }] = await Promise.all([
    admin.from("group_members").select("user_id").eq("group_id", after.group_id).eq("user_id", person).maybeSingle(),
    admin.from("user_settings").select("*").eq("user_id", person).maybeSingle(),
  ]);
  // Someone who left the household no longer sees the item.
  if (!member || !priceAlertsOn(settings as { price_alerts?: boolean | null } | null)) return;
  await push(admin, [person], targetAlertText(after, currency));
}
