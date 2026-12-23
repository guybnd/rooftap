import { NextResponse } from "next/server";
import { parseAppAccess } from "@homeup/core";
import { demoRefusal } from "@/lib/demo-account/limits";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";
import { listConnections, revokeConnection, setConnectionAccess } from "@/lib/mcp-oauth";

// Apps the signed-in user connected to the MCP server by signing in (web and
// native settings panels). Same session rules as /api/pat.

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ connections: await listConnections(createAdminClient(), user.id) });
}

// PATCH /api/oauth/connections { id, access } changes what one app may do, from
// its next call.
export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const refused = demoRefusal(user.id);
  if (refused) return refused;
  let body: { id?: unknown; access?: unknown } | null = null;
  try {
    body = await req.json();
  } catch {
    // Not JSON: it gets the 400 below.
  }
  const access = parseAppAccess(body?.access);
  if (typeof body?.id !== "string" || !access) return NextResponse.json({ error: "An app id and an access level are required." }, { status: 400 });
  if (!(await setConnectionAccess(createAdminClient(), user.id, body.id, access))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, access });
}

// DELETE /api/oauth/connections?id=<connection id> disconnects one app.
export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  await revokeConnection(createAdminClient(), user.id, id);
  return NextResponse.json({ ok: true });
}
