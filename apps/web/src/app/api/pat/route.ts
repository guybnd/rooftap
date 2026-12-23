import { NextResponse } from "next/server";
import { demoRefusal } from "@/lib/demo-account/limits";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";
import { parseAppAccess, patExpiryDays } from '@homeup/core';
import { getActivePat, issueToken, revokePat, setPatAccess } from '@/lib/pat';

// Self-service PAT management for the signed-in user (HOUP-4). user_id is
// always resolved server-side from the session — personal_access_tokens has
// zero client RLS, so this route (via the service-role admin client) is the
// only way a browser can touch it.
const BOT_TOKEN_LABEL = "Rooftap bot access";

// POST/PUT take an optional `{ expiry }` (a PatExpiryChoice); no body means
// the default, which is never. POST also takes `{ access }`, the key's level;
// an app from before the levels sends none and gets the full access it asks for.
async function body(req: Request): Promise<{ expiry?: unknown; access?: unknown } | null> {
  return req.json().catch(() => null);
}

function invalidExpiry() {
  return NextResponse.json({ error: "Unknown expiry choice." }, { status: 400 });
}

function invalidAccess() {
  return NextResponse.json({ error: "Unknown access level." }, { status: 400 });
}

// GET /api/pat — status of the caller's active token (never the hash).
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const pat = await getActivePat(admin, user.id);
  return NextResponse.json({ active: !!pat, pat });
}

// POST /api/pat — generate a new token. Refuses if one is already active
// (one-active-token-per-user); use PUT to refresh instead. An expired token
// doesn't count as active: it is revoked and replaced.
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const refused = demoRefusal(user.id);
  if (refused) return refused;
  const sent = await body(req);
  const expiresInDays = patExpiryDays(sent?.expiry);
  if (expiresInDays === undefined) return invalidExpiry();
  const access = parseAppAccess(sent?.access);
  if (sent?.access !== undefined && !access) return invalidAccess();

  const admin = createAdminClient();
  const existing = await getActivePat(admin, user.id);
  if (existing && !existing.expired) {
    return NextResponse.json({ error: "A token is already active. Refresh or revoke it first." }, { status: 409 });
  }
  // A key that replaces an expired one keeps its level, unless a level was sent.
  const kept = existing ? ((await revokePat(admin, user.id)) ?? "read") : "full";

  const token = await issueToken(admin, user.id, BOT_TOKEN_LABEL, expiresInDays, access ?? kept);
  return NextResponse.json({ token });
}

// PUT /api/pat — refresh: revoke the existing token and issue a new one.
export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const refused = demoRefusal(user.id);
  if (refused) return refused;
  const expiresInDays = patExpiryDays((await body(req))?.expiry);
  if (expiresInDays === undefined) return invalidExpiry();

  const admin = createAdminClient();
  // The new key gets the level of the key this call revoked, so a refresh never
  // widens it. With nothing to revoke there is no level to keep: no new key.
  const kept = await revokePat(admin, user.id);
  if (!kept) return NextResponse.json({ error: "That key is already revoked. Generate a new one." }, { status: 409 });
  const token = await issueToken(admin, user.id, BOT_TOKEN_LABEL, expiresInDays, kept);
  return NextResponse.json({ token });
}

// PATCH /api/pat { access } changes what the active key may do, from its next call.
export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const refused = demoRefusal(user.id);
  if (refused) return refused;
  const access = parseAppAccess((await body(req))?.access);
  if (!access) return invalidAccess();
  if (!(await setPatAccess(createAdminClient(), user.id, access))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, access });
}

// DELETE /api/pat — revoke the caller's active token.
export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  await revokePat(admin, user.id);
  return NextResponse.json({ ok: true });
}
