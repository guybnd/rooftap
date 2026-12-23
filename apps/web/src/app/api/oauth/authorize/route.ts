import { NextResponse } from "next/server";
import { parseAppAccess } from "@homeup/core";
import { demoRefusal } from "@/lib/demo-account/limits";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";
import { checkAuthorizeRequest, createAuthorizationCode, redirectWith } from "@/lib/mcp-oauth";

// The consent form on /oauth/authorize posts here. Session cookies are
// SameSite=Lax, so a cross-site form can't carry them; the origin check is
// belt and braces on top of that.
export async function POST(req: Request) {
  const { origin } = new URL(req.url);
  const sentFrom = req.headers.get("origin");
  if (sentFrom && sentFrom !== origin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(new URL("/login", origin), 303);

  const form = await req.formData();
  const params = { get: (name: string) => (typeof form.get(name) === "string" ? (form.get(name) as string) : null) };
  const admin = createAdminClient();
  const check = await checkAuthorizeRequest(admin, params);
  if (!check.ok) return NextResponse.json({ error: check.message }, { status: 400 });

  const { request } = check;
  if (params.get("decision") !== "allow") {
    return NextResponse.redirect(redirectWith(request.redirectUri, { error: "access_denied", state: request.state }), 303);
  }
  const refused = demoRefusal(user.id);
  if (refused) return refused;
  // The level picked on the consent screen. Without one (a page opened before
  // the choice existed) nothing is guessed: the person starts again.
  const access = parseAppAccess(params.get("access"));
  if (!access) return NextResponse.json({ error: "Choose what this app may do. Go back to the app and connect again." }, { status: 400 });
  const code = await createAuthorizationCode(admin, user.id, request, params.get("shared_device") === "on", access);
  return NextResponse.redirect(redirectWith(request.redirectUri, { code, state: request.state }), 303);
}
