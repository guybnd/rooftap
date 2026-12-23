import { webPageUrl } from "@homeup/core";
import { memberRoute, refuse, sessionRoute } from "@/lib/api-route";

// FLUX-128: persist / remove a browser's Web Push subscription.

// A push endpoint is later POSTed to verbatim by the server, so it must be a
// public https:// address, never one inside the server's own network. Real push
// services (FCM, Mozilla, WNS) all are.
function isValidEndpoint(endpoint: string): boolean {
  return webPageUrl(endpoint)?.protocol === "https:";
}

interface SentSubscription {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}

// POST: upsert the subscription for the current user (keyed on endpoint).
export const POST = memberRoute({ noHousehold: { status: 400, error: "No group" } }, async ({ userId, admin, groupId, request, json }) => {
  const body = await json<SentSubscription & { subscription?: SentSubscription }>();
  const { endpoint, keys } = body.subscription ?? body;
  const { p256dh, auth } = keys ?? {};
  if (!endpoint || !p256dh || !auth || !isValidEndpoint(endpoint)) {
    return refuse(400, "Invalid subscription");
  }

  const { error } = await admin
    .from("push_subscriptions")
    .upsert(
      {
        user_id: userId,
        group_id: groupId,
        endpoint,
        p256dh,
        auth,
        user_agent: request.headers.get("user-agent") ?? null,
      },
      { onConflict: "endpoint" }
    );
  if (error) throw error;

  return { ok: true };
});

// DELETE: remove the subscription by endpoint for the current user.
export const DELETE = sessionRoute({}, async ({ userId, admin, json }) => {
  const body = await json<SentSubscription & { subscription?: SentSubscription }>();
  const endpoint = body.endpoint ?? body.subscription?.endpoint;
  if (!endpoint) {
    return refuse(400, "Missing endpoint");
  }
  const { error } = await admin
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", endpoint)
    .eq("user_id", userId);
  if (error) throw error;

  return { ok: true };
});
