import { reportError } from "@homeup/core";
import { authGateway } from "@homeup/core";
import { isServerOperator } from "@/lib/admin-auth";
import { isUsernameEmail, memberEmailAccountsAllowed } from "@/lib/member-email-accounts";
import { ownerRoute, refuse, type RouteRequest } from "@/lib/api-route";

// Owner-only group member management: create a household member account
// directly (no SMTP invite round-trip) and manage existing members.
// The client-side "Users" panel gates itself on isGroupOwner, but that check
// is cosmetic — the real boundary is ownerRoute (requireOwner in
// src/lib/admin-auth.ts), which every verb runs before touching data.
// HOUP-242: POST/DELETE take an explicit groupId (the caller must claim
// ownership of THAT group, not "some group") — GET has no request body to
// source one from, so it keeps deriving the caller's owned group server-side.

type MemberProfile = { id: string; email: string; display_name: string; avatar_url: string };

// Username-or-email normalizer (HOUP-23 hasn't landed a shared helper yet —
// inlined per the ticket's key decision; identical rule to
// src/app/api/auth/bypass/route.ts:29).
function normalizeIdentifier(identifier: string): string {
  const trimmed = identifier.trim();
  return trimmed.includes("@") ? trimmed : `${trimmed}@homeup.local`;
}

export const GET = ownerRoute({}, async ({ admin, groupId }) => {
  const { data: members, error } = await admin
    .from("group_members")
    .select("user_id, role, joined_at")
    .eq("group_id", groupId);
  if (error) {
    return refuse(500, "Failed to load members");
  }

  const ids = (members ?? []).map((m) => m.user_id);
  const profiles: MemberProfile[] = ids.length
    ? ((await admin.rpc("get_member_profiles", { member_ids: ids })).data as MemberProfile[] | null) ?? []
    : [];
  const profileMap = new Map<string, MemberProfile>(profiles.map((p) => [p.id, p]));

  const result = (members ?? []).map((m) => {
    const profile = profileMap.get(m.user_id);
    return {
      userId: m.user_id,
      role: m.role,
      joinedAt: m.joined_at,
      displayName: profile?.display_name || profile?.email || m.user_id,
      email: profile?.email ?? null,
    };
  });

  return { members: result };
});

/** POST and DELETE name the household in the body, so the owner check is for that one. */
async function namedHousehold(req: RouteRequest) {
  const { groupId } = await req.json<{ groupId?: string }>();
  return groupId || refuse(400, "Missing groupId");
}

export const POST = ownerRoute({ household: namedHousehold }, async ({ admin, groupId, json }) => {
  const { identifier, password, displayName } = await json<{ identifier?: string; password?: string; displayName?: string }>();

  if (!identifier?.trim() || !password || password.length < 6) {
    return refuse(400, "A username or email, and a password of at least 6 characters, are required");
  }

  const email = normalizeIdentifier(identifier);
  const name = displayName?.trim() || identifier.trim();

  if (!isUsernameEmail(email) && !memberEmailAccountsAllowed()) {
    return refuse(403, "On this server you can make username accounts only. To add someone with an email address, invite them from Household.");
  }
  // Never mint an account that would carry server operator rights.
  if (isServerOperator({ email } as Parameters<typeof isServerOperator>[0])) {
    return refuse(409, "A user with that username or email already exists");
  }

  const { data: existing } = await authGateway.admin.listUsers(admin);
  if (existing?.users?.some((u) => u.email === email)) {
    return refuse(409, "A user with that username or email already exists");
  }

  const { data: created, error: createError } = await authGateway.admin.createUser(admin, {
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name, username: identifier.trim() },
  });
  if (createError || !created.user) {
    return refuse(500, createError?.message ?? "Failed to create user");
  }

  // handle_new_user_group() already gave the new auth user their own personal
  // "My Group" (role owner) via the on_auth_user_created trigger. That exists
  // for self-service signups who need somewhere to land, but an admin-created
  // member is being placed into an existing household, so the personal group
  // is dead weight that leaves them in two groups at once — and the active-
  // group lookup in packages/core then has to pick one. Drop it before the
  // real membership insert so there is only ever one group to resolve.
  //
  // `created.user.id` is a freshly minted auth user, so created_by can only
  // match the group the trigger just made; the id guard is belt-and-braces
  // against ever touching the caller's household on an unfiltered delete.
  const { error: cleanupError } = await admin
    .from("groups")
    .delete()
    .eq("created_by", created.user.id)
    .neq("id", groupId);
  if (cleanupError) {
    // Non-fatal. Worst case the user keeps a stray empty group; the ordering
    // in fetchGroupData still resolves them into the household deterministically.
    reportError("Failed to remove auto-created personal group:", cleanupError);
  }

  // Add them to the caller's group as a member — the household they'll use.
  const { error: memberError } = await admin
    .from("group_members")
    .insert({ group_id: groupId, user_id: created.user.id, role: "member" });
  if (memberError) {
    return refuse(500, "User was created but could not be added to your group");
  }

  return { userId: created.user.id, email, password, displayName: name };
});

export const DELETE = ownerRoute({ household: namedHousehold }, async ({ user, admin, groupId, json }) => {
  const { userId } = await json<{ userId?: string }>();
  if (!userId) {
    return refuse(400, "Missing userId");
  }
  if (userId === user.id) {
    return refuse(400, "You cannot remove yourself");
  }

  const { data: target } = await admin
    .from("group_members")
    .select("role")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  if (target?.role === "owner") {
    return refuse(400, "Cannot remove the group owner");
  }

  const { error } = await admin
    .from("group_members")
    .delete()
    .eq("group_id", groupId)
    .eq("user_id", userId);
  if (error) {
    return refuse(500, "Failed to remove member");
  }

  return { ok: true };
});
