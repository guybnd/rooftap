import { demoRefusal } from "@/lib/demo-account/limits";
import { assistantErrorResponse } from "@/lib/assistant/service";
import { createLinkCode, telegramConfig } from "@/lib/assistant/telegram";
import { assistantRoute } from "@/lib/assistant/route";

// HOUP-446: the signed-in member's Telegram link. GET says whether this
// server runs a bot and whether they're linked; POST makes a one-time code
// to send the bot as /start CODE; DELETE disconnects their account.

export const GET = assistantRoute({ allowNoAccess: true }, async (ctx) => {
  const config = await telegramConfig();
  const { data } = await ctx.admin
    .from("assistant_telegram_links")
    .select("telegram_username, created_at")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  const link = data as { telegram_username: string | null; created_at: string } | null;
  return {
    configured: !!config,
    botUsername: config?.username ?? null,
    linked: link ? { username: link.telegram_username, since: link.created_at } : null,
  };
});

export const POST = assistantRoute({}, async (ctx) => {
  const refused = demoRefusal(ctx.userId);
  if (refused) return refused;
  const config = await telegramConfig();
  if (!config) return assistantErrorResponse(404, "Telegram is not set up on this server.");
  try {
    const { code, expiresAt } = await createLinkCode(ctx.admin, ctx.userId, ctx.groupId);
    const link = config.username ? `https://t.me/${config.username}?start=${code}` : null;
    return { code, expiresAt, link };
  } catch (err) {
    return assistantErrorResponse(500, err instanceof Error ? err.message : "Could not make a code");
  }
});

export const DELETE = assistantRoute({ allowNoAccess: true }, async (ctx) => {
  const { error } = await ctx.admin.from("assistant_telegram_links").delete().eq("user_id", ctx.userId);
  if (error) return assistantErrorResponse(500, error.message);
  return { ok: true };
});
