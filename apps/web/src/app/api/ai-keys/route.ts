import { demoRefusal } from "@/lib/demo-account/limits";
import {
  aiAccess,
  aiKeyLast4,
  cleanAiKey,
  isAiKeyProvider,
  PLUS_AI_READS_PER_MONTH,
  type HouseholdAiKeysStatus,
} from "@homeup/core";
import { hasServerOperators, isServerOperator } from "@/lib/admin-auth";
import { billingMode, householdTier } from "@/lib/limits";
import { monthReads } from "@/lib/ai/access";
import { canStoreHouseholdKeys, encryptHouseholdKey, householdKeyRows } from "@/lib/ai/household-keys";
import { memberRoute, refuse } from "@/lib/api-route";

// HOUP-436: a household's own AI keys (Settings > AI keys). Every member sees
// which providers have a key (last four characters only) and how many of
// this month's AI reads went on the server's key; owners add and remove keys.
// The key itself never leaves the server once saved.

const NOT_OWNER = "Only a household owner can change AI keys.";

export const GET = memberRoute({}, async (ctx) => {
  const [rows, tier, used] = await Promise.all([
    householdKeyRows(ctx.admin, ctx.groupId),
    householdTier(ctx.admin, ctx.groupId),
    monthReads(ctx.admin, ctx.groupId),
  ]);
  const access = aiAccess(tier, billingMode());
  const status: HouseholdAiKeysStatus = {
    keys: rows.filter((r) => isAiKeyProvider(r.provider)).map((r) => ({ provider: r.provider as HouseholdAiKeysStatus["keys"][number]["provider"], last4: r.last4, createdAt: r.created_at })),
    access,
    used,
    allowance: access === "allowance" ? PLUS_AI_READS_PER_MONTH : null,
    isOwner: ctx.isOwner,
    canStore: canStoreHouseholdKeys(),
    // The person runs the server, or it's self-hosted with an operator who
    // manages its keys: the server's own keys already cover this household.
    // A self-hosted server with no operator named keeps household keys, the
    // only way to add a key from the app there.
    serverKeysCover: isServerOperator(ctx.user) || (billingMode() !== "on" && hasServerOperators()),
  };
  return status;
});

export const PUT = memberRoute({}, async (ctx) => {
  if (!ctx.isOwner) return refuse(403, NOT_OWNER);
  const refused = demoRefusal(ctx.userId);
  if (refused) return refused;
  if (!canStoreHouseholdKeys()) {
    return refuse(503, "This server isn't set up to store household keys yet (HOUSEHOLD_KEYS_SECRET).");
  }
  const body = await ctx.json();
  if (!isAiKeyProvider(body.provider)) return refuse(400, "Unknown provider");
  const key = cleanAiKey(body.key);
  if (!key) return refuse(400, "That doesn't look like an API key.");

  const { error } = await ctx.admin.from("household_ai_keys").upsert({
    group_id: ctx.groupId,
    provider: body.provider,
    encrypted_key: encryptHouseholdKey(key),
    last4: aiKeyLast4(key),
    created_by: ctx.userId,
    created_at: new Date().toISOString(),
  });
  if (error) return refuse(500, `The key couldn't be saved: ${error.message}`);
  return { ok: true, last4: aiKeyLast4(key) };
});

export const DELETE = memberRoute({}, async (ctx) => {
  if (!ctx.isOwner) return refuse(403, NOT_OWNER);
  const provider = ctx.query.get("provider");
  if (!isAiKeyProvider(provider)) return refuse(400, "Unknown provider");
  const { error } = await ctx.admin.from("household_ai_keys").delete().eq("group_id", ctx.groupId).eq("provider", provider);
  if (error) return refuse(500, `The key couldn't be removed: ${error.message}`);
  return { ok: true };
});
