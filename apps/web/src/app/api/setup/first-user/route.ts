import { authGateway } from "@homeup/core";
import { NextResponse } from "next/server";
import { normalizeIdentifier } from "@homeup/core";
import { publicRoute, refuse } from "@/lib/api-route";

// Public, unauthenticated: the one remaining signup door once GoTrue's own
// disable_signup closes /auth/v1/signup (HOUP-310). Self-gated on "does any
// user already exist" via the same listUsers({page:1,perPage:1}) count
// api/setup/status/route.ts uses — fail closed if that read errors.
export const POST = publicRoute({}, async ({ admin, json }) => {
  const { identifier, password, displayName } = await json<{ identifier?: string; password?: string; displayName?: string }>();

  if (!identifier?.trim() || !password || password.length < 6) {
    return refuse(400, "A username or email, and a password of at least 6 characters, are required");
  }

  const { data: existing, error: listError } = await authGateway.admin.listUsers(admin, { page: 1, perPage: 1 });
  if (listError) {
    return refuse(503, "Could not reach the auth service");
  }
  if ((existing?.users.length ?? 0) > 0) {
    return refuse(409, "Registration is closed");
  }

  const email = normalizeIdentifier(identifier);
  const { data: created, error: createError } = await authGateway.admin.createUser(admin, {
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: displayName?.trim() || identifier.trim() },
  });
  if (createError || !created.user) {
    return refuse(500, createError?.message ?? "Failed to create user");
  }

  return NextResponse.json({ userId: created.user.id, email }, { status: 201 });
});
