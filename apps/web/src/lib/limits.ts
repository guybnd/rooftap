import { reportError } from "@homeup/core";
import { appEnv } from "@/lib/env";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { entitlementTier, type EntitlementTier, type GroupEntitlements } from "@homeup/core";

// Plans and limits in one place (HOUP-861, gateway audit). The rules (what
// each plan may do) stay pure in core's entitlements.ts; this file is the
// only server code that reads a household's plan or counts a rate limit, so
// a new billing provider or limiter changes this file. limits-reads.test.ts
// fails `group_entitlements` or a rate limit call anywhere else, and an API
// route that asks a map, address or weather service without lookupRefusal.

/** Hosted Rooftap sets ROOFTAP_BILLING=on; self-hosted servers leave it off, so every household there acts as Plus with no caps. */
export function billingMode(): "on" | "off" {
  return appEnv.ROOFTAP_BILLING?.trim().toLowerCase() === "on" ? "on" : "off";
}

/** A household's plan row from `group_entitlements`, or null (Free). */
export async function householdEntitlements(admin: SupabaseClient, groupId: string): Promise<GroupEntitlements | null> {
  const { data } = await admin.from("group_entitlements").select("*").eq("group_id", groupId).maybeSingle();
  return (data as GroupEntitlements | null) ?? null;
}

/** A household's plan tier (no row = Free). */
export async function householdTier(admin: SupabaseClient, groupId: string): Promise<EntitlementTier> {
  return entitlementTier(await householdEntitlements(admin, groupId));
}

/** Which key's per-minute budget a request counts against: a bot key, or an app connected by sign-in. */
export type TokenKind = "pat" | "oauth";

const RATE_LIMIT_RPC: Record<TokenKind, { fn: string; arg: string }> = {
  pat: { fn: "pat_rate_limit_hit", arg: "p_pat_id" },
  oauth: { fn: "oauth_rate_limit_hit", arg: "p_token_id" },
};

/**
 * Counts one request against a token's per-minute budget: true while it is
 * within `limit`. Fails open on a database error (e.g. a self-hosted server
 * that hasn't applied the migration yet), so a counter problem never locks a
 * household out of its own data.
 */
export async function withinTokenRateLimit(admin: SupabaseClient, kind: TokenKind, tokenId: string, limit: number): Promise<boolean> {
  const { fn, arg } = RATE_LIMIT_RPC[kind];
  const { data, error } = await admin.rpc(fn, { [arg]: tokenId, p_limit: limit });
  if (error) {
    reportError(`[${kind}] rate limit check failed`, error.message);
    return true;
  }
  return data !== false;
}

/** Far above what the busiest screen asks (Home search draws about 30 routes), far below what drains a server's allowance. */
export const LOOKUPS_PER_MINUTE = 120;
const LOOKUPS_PER_DAY = 2000;

/**
 * Counts `calls` lookups this person makes of the outside services behind
 * addresses, maps, travel times and weather: the 429 to answer with once they
 * are past the limit, else null. The server pays for these, or shares a free
 * allowance with everyone on it, and any signed-in person can call them.
 * Fails open like withinTokenRateLimit.
 */
export async function lookupRefusal(userId: string, calls = 1): Promise<NextResponse | null> {
  if (calls <= 0) return null;
  const { data, error } = await createAdminClient().rpc("user_call_hit", {
    p_user_id: userId,
    p_kind: "lookup",
    p_per_minute: LOOKUPS_PER_MINUTE,
    p_per_day: LOOKUPS_PER_DAY,
    p_calls: calls,
  });
  if (error) reportError("[lookup] rate limit check failed", error.message);
  if (error || data !== false) return null;
  return NextResponse.json({ error: "That's a lot of lookups. Try again in a minute." }, { status: 429 });
}

/**
 * Holds room for one upload in the household's document space, in one step so
 * uploads started together can't all pass on the same free space. False when
 * it doesn't fit.
 */
export async function holdDocumentSpace(admin: SupabaseClient, groupId: string, sizeBytes: number, limitBytes: number): Promise<boolean> {
  const { data, error } = await admin.rpc("hold_document_bytes", { p_group_id: groupId, p_bytes: sizeBytes, p_limit: limitBytes });
  if (error) throw new Error(`hold_document_bytes: ${error.message}`);
  return data === true;
}

/** What the household's documents take now, without uploads that are still running. */
export async function storedDocumentBytes(admin: SupabaseClient, groupId: string): Promise<number> {
  const { data, error } = await admin.rpc("group_document_bytes", { target_group_id: groupId });
  if (error) throw new Error(`group_document_bytes: ${error.message}`);
  return Number(data ?? 0);
}
