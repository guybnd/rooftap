import type { SupabaseClient } from "@supabase/supabase-js";
import { isKeptFrom, type Group, type ShopperWant } from "@homeup/core";
import { guardedRoute, refuse, sessionCaller, type Handler, type RouteHandler, type RouteErrorOptions, type RouteParams, type RouteRequest } from "@/lib/api-route";

// HOUP-434: how every /api/shopper route starts: a signed-in person, the
// shopper module on for their household, and, for `wantRoute`, a want that
// belongs to a household they're in.

export interface ShopperCaller {
  admin: SupabaseClient;
  userId: string;
  group: Group;
}


async function shopperGroup(admin: SupabaseClient, userId: string, groupId?: string): Promise<Group | null> {
  const membership = admin.from("group_members").select("group_id").eq("user_id", userId);
  const { data: rows } = groupId ? await membership.eq("group_id", groupId).limit(1) : await membership.limit(1);
  const member = rows?.[0];
  if (!member) return null;
  const { data: group } = await admin.from("groups").select("*").eq("id", member.group_id).single();
  return group as Group | null;
}

export function shopperRoute<P extends RouteParams = RouteParams>(options: RouteErrorOptions, handler: Handler<ShopperCaller, P>): RouteHandler<P> {
  return guardedRoute<ShopperCaller, P>(
    async (req) => {
      const caller = await sessionCaller(req, ["shopper"]);
      if (caller instanceof Response) return caller;
      const { admin, userId } = caller;
      const group = await shopperGroup(admin, userId);
      return group ? { admin, userId, group } : refuse(404, "Not found");
    },
    options,
    handler
  );
}

/** A route about one watched item: `wantId` reads its id from the request. */
export function wantRoute<P extends RouteParams = RouteParams>(
  options: RouteErrorOptions & { wantId: (req: RouteRequest<P>) => Promise<unknown> },
  handler: Handler<ShopperCaller & { want: ShopperWant }, P>
): RouteHandler<P> {
  return guardedRoute<ShopperCaller & { want: ShopperWant }, P>(
    async (req) => {
      const caller = await sessionCaller(req, ["shopper"]);
      if (caller instanceof Response) return caller;
      const { admin, userId } = caller;
      const wantId = await options.wantId(req);
      if (typeof wantId !== "string" || !wantId) return refuse(400, "wantId is required");
      const { data } = await admin.from("shopper_wants").select("*").eq("id", wantId).eq("deleted", false).maybeSingle();
      const want = data as ShopperWant | null;
      // A watch kept from this person (a surprise gift, Occasions) doesn't exist for them.
      if (!want || isKeptFrom(want, userId)) return refuse(404, "Not found");
      const group = await shopperGroup(admin, userId, want.group_id);
      return group ? { admin, userId, group, want } : refuse(404, "Not found");
    },
    options,
    handler
  );
}

/** The household's member ids, for checking who a search or watch is kept from. */
export async function groupMemberIds(admin: SupabaseClient, groupId: string): Promise<string[]> {
  const { data } = await admin.from("group_members").select("user_id").eq("group_id", groupId);
  return ((data ?? []) as { user_id: string }[]).map((m) => m.user_id);
}
