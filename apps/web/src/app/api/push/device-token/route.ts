import { memberRoute, refuse, sessionRoute } from "@/lib/api-route";

// HOUP-154: persist / remove a native device's Expo push token. Sibling to
// apps/web/src/app/api/push/subscribe/route.ts (Web Push) — separate table
// (device_push_tokens) and shape, same group-lookup + service-role upsert
// pattern. Auth goes through the shared, Bearer-capable getSessionUser
// (native has no cookie jar for this origin and sends `Authorization: Bearer
// <token>` instead — the inline cookie-only helper in subscribe/route.ts
// would 401 every mobile call).

// POST: upsert the device token for the current user (keyed on the token itself).
export const POST = memberRoute({ noHousehold: { status: 400, error: "No group" } }, async ({ userId, admin, groupId, json }) => {
  const { expoPushToken, platform, deviceId } = await json<{ expoPushToken?: string; platform?: string; deviceId?: string }>();
  if (!expoPushToken || (platform !== "android" && platform !== "ios")) {
    return refuse(400, "Invalid device token");
  }

  const { error } = await admin
    .from("device_push_tokens")
    .upsert(
      {
        user_id: userId,
        group_id: groupId,
        expo_push_token: expoPushToken,
        platform,
        device_id: deviceId ?? null,
      },
      { onConflict: "expo_push_token" }
    );
  if (error) throw error;

  return { ok: true };
});

// DELETE: remove the device token by token for the current user.
export const DELETE = sessionRoute({}, async ({ userId, admin, json }) => {
  const { expoPushToken } = await json<{ expoPushToken?: string }>();
  if (!expoPushToken) {
    return refuse(400, "Missing expoPushToken");
  }
  const { error } = await admin
    .from("device_push_tokens")
    .delete()
    .eq("expo_push_token", expoPushToken)
    .eq("user_id", userId);
  if (error) throw error;

  return { ok: true };
});
