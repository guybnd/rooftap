import { reportError } from "@homeup/core";
import { appEnv } from "@/lib/env";
import { AiBlockedError, recordAiRead, resolveAiKey, type ResolvedAiKey } from "@/lib/ai/access";
import { runStructuredParse } from "@/lib/ai/providers";
import { billingMode, householdTier } from "@/lib/limits";
import { householdKeys } from "@/lib/ai/household-keys";
import { requireModules } from "@/lib/server-modules";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refuse, signedRoute, type RouteRequest } from "@/lib/api-route";
import { sameSecret } from "@/lib/same-secret";

// The morning summary in the Assistant's words. Only the notify-morning-summary
// Edge Function calls this, with the same secret the cron job and database
// triggers use for the notify-* functions. It sends the plain lines it built;
// this answers { title, body } in a few sentences, or 402 when the household
// has no Plus (the Assistant-written summary is a Plus feature; self-hosted
// servers and households with their own AI key always have it). On any
// failure the function sends the plain list instead.
export const maxDuration = 30;

const SYSTEM_PROMPT = [
  "You write the morning notification for one person in a household app.",
  "You get the plain lines of their day. Use only those facts, never add any.",
  "Write a title of at most 45 characters and a body of two or three short sentences, at most 280 characters.",
  "Lead with what needs doing first. Name overdue to-dos when there are few; with many, give the count and name the oldest.",
  "Plain, warm, everyday words. No emoji, no em dashes, no exclamation marks, no greeting by name.",
].join(" ");

const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "At most 45 characters." },
    body: { type: "string", description: "Two or three sentences, at most 280 characters." },
  },
  required: ["title", "body"],
  additionalProperties: false,
};

async function fromNotify({ request }: RouteRequest): Promise<{ admin: SupabaseClient } | Response> {
  const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const secrets = [appEnv.PUSH_NOTIFY_SECRET, appEnv.SUPABASE_SERVICE_ROLE_KEY].filter((s): s is string => !!s);
  return secrets.some((s) => sameSecret(bearer, s)) ? { admin: createAdminClient() } : refuse(401, "Unauthorized");
}

export const POST = signedRoute({ check: fromNotify }, async ({ admin, json }) => {
  const input = await json<{ user_id?: unknown; group_id?: unknown; title?: unknown; lines?: unknown }>();
  const userId = typeof input.user_id === "string" ? input.user_id : "";
  const groupId = typeof input.group_id === "string" ? input.group_id : "";
  const lines = Array.isArray(input.lines) ? input.lines.filter((l): l is string => typeof l === "string").slice(0, 30) : [];
  if (!userId || !groupId || lines.length === 0) return refuse(400, "Missing the summary");

  const off = await requireModules(userId, "assistant");
  if (off) return off;

  if (billingMode() === "on") {
    const tier = await householdTier(admin, groupId);
    if (tier === "free" && (await householdKeys(admin, groupId)).size === 0) {
      return refuse(402, "The Assistant-written summary comes with Plus.", { code: "plus" });
    }
  }

  let key: ResolvedAiKey;
  try {
    key = await resolveAiKey(userId, "summary", admin);
  } catch (e) {
    if (e instanceof AiBlockedError) return refuse(402, e.message, { code: e.code });
    throw e;
  }

  try {
    const plain = typeof input.title === "string" ? input.title : "";
    const out = await runStructuredParse(
      key.provider,
      { systemPrompt: SYSTEM_PROMPT, userText: [plain, ...lines].join("\n"), schema: SCHEMA, schemaName: "morning_summary" },
      key.apiKey,
      key.model,
    );
    await recordAiRead(key, admin);
    const title = typeof out.title === "string" ? out.title.trim().slice(0, 60) : "";
    const body = typeof out.body === "string" ? out.body.trim().slice(0, 400) : "";
    if (!body) return refuse(502, "Empty answer");
    return { title: title || plain, body };
  } catch (err) {
    reportError("[morning-summary] the Assistant could not write it", err instanceof Error ? err.message : err);
    return refuse(502, "The Assistant could not write it");
  }
});
