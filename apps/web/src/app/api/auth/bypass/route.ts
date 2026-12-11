import { authGateway } from "@homeup/core";
import { appEnv } from "@/lib/env";
import { createRouteClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const bypassAllowed =
    process.env.NODE_ENV !== "production" || appEnv.ALLOW_AUTH_BYPASS === "true";
  if (!bypassAllowed) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const expectedUsername = appEnv.BYPASS_USERNAME;
  const expectedPassword = appEnv.BYPASS_PASSWORD;

  if (!expectedUsername || !expectedPassword) {
    return NextResponse.json(
      { error: "Bypass login is not configured on this server" },
      { status: 503 }
    );
  }

  const { username, password } = await request.json();

  if (username !== expectedUsername || password !== expectedPassword) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const supabaseAdmin = createAdminClient();

  const bypassEmail = `${expectedUsername}@homeup.local`;

  const { data: existingUsers } = await authGateway.admin.listUsers(supabaseAdmin);
  let userId: string;

  const existing = existingUsers?.users?.find((u) => u.email === bypassEmail);
  if (existing) {
    userId = existing.id;
  } else {
    const { data: newUser, error: createError } =
      await authGateway.admin.createUser(supabaseAdmin, {
        email: bypassEmail,
        password: expectedPassword,
        email_confirm: true,
        user_metadata: { name: "Dev Admin", bypass: true },
      });
    if (createError || !newUser.user) {
      return NextResponse.json({ error: "Failed to create bypass user" }, { status: 500 });
    }
    userId = newUser.user.id;
  }

  const { data: linkData, error: linkError } =
    await authGateway.admin.generateLink(supabaseAdmin, {
      type: "magiclink",
      email: bypassEmail,
    });

  if (linkError || !linkData) {
    return NextResponse.json({ error: "Failed to generate session" }, { status: 500 });
  }
  const supabase = await createRouteClient();

  const linkUrl = new URL(linkData.properties.action_link);
  const token_hash = linkUrl.searchParams.get("token_hash") ?? linkUrl.searchParams.get("token");
  if (!token_hash) {
    return NextResponse.json({ error: "Failed to extract token" }, { status: 500 });
  }

  const { error: verifyError } = await authGateway.verifyOtp(supabase, {
    token_hash,
    type: "magiclink",
  });

  if (verifyError) {
    return NextResponse.json({ error: "Session creation failed" }, { status: 500 });
  }

  return NextResponse.json({ success: true, redirect: "/" });
}
