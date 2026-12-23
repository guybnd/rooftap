import { authGateway } from "@homeup/core";
import { appEnv } from "@/lib/env";
import { createRouteClient } from "@/lib/supabase/server";
import { publicRoute, refuse } from "@/lib/api-route";

export const POST = publicRoute({}, async ({ admin, json }) => {
  const bypassAllowed =
    process.env.NODE_ENV !== "production" || appEnv.ALLOW_AUTH_BYPASS === "true";
  if (!bypassAllowed) {
    return refuse(404, "Not found");
  }

  const expectedUsername = appEnv.BYPASS_USERNAME;
  const expectedPassword = appEnv.BYPASS_PASSWORD;

  if (!expectedUsername || !expectedPassword) {
    return refuse(503, "Bypass login is not configured on this server");
  }

  const { username, password } = await json();

  if (username !== expectedUsername || password !== expectedPassword) {
    return refuse(401, "Invalid credentials");
  }

  const bypassEmail = `${expectedUsername}@homeup.local`;

  const { data: existingUsers } = await authGateway.admin.listUsers(admin);
  let userId: string;

  const existing = existingUsers?.users?.find((u) => u.email === bypassEmail);
  if (existing) {
    userId = existing.id;
  } else {
    const { data: newUser, error: createError } =
      await authGateway.admin.createUser(admin, {
        email: bypassEmail,
        password: expectedPassword,
        email_confirm: true,
        user_metadata: { name: "Dev Admin", bypass: true },
      });
    if (createError || !newUser.user) {
      return refuse(500, "Failed to create bypass user");
    }
    userId = newUser.user.id;
  }

  const { data: linkData, error: linkError } =
    await authGateway.admin.generateLink(admin, {
      type: "magiclink",
      email: bypassEmail,
    });

  if (linkError || !linkData) {
    return refuse(500, "Failed to generate session");
  }
  const supabase = await createRouteClient();

  const linkUrl = new URL(linkData.properties.action_link);
  const token_hash = linkUrl.searchParams.get("token_hash") ?? linkUrl.searchParams.get("token");
  if (!token_hash) {
    return refuse(500, "Failed to extract token");
  }

  const { error: verifyError } = await authGateway.verifyOtp(supabase, {
    token_hash,
    type: "magiclink",
  });

  if (verifyError) {
    return refuse(500, "Session creation failed");
  }

  return { success: true, redirect: "/" };
});
