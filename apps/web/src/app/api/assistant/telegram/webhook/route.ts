import { reportError } from "@homeup/core";
import { createAdminClient } from "@/lib/supabase/admin";
import { handleTelegramUpdate, telegramApi, telegramConfig, type TgUpdate } from "@/lib/assistant/telegram";
import { refuse, signedRoute, type RouteRequest } from "@/lib/api-route";
import { sameSecret } from "@/lib/same-secret";

// HOUP-446: Telegram delivers bot updates here, either directly (setWebhook
// with secret_token) or through the self-host poller, which forwards each
// update with the same secret header. Always 200 once the secret matches, so
// Telegram never retries an update the bot chose to ignore.
export const maxDuration = 60;

type Config = NonNullable<Awaited<ReturnType<typeof telegramConfig>>>;

async function fromTelegram({ request }: RouteRequest): Promise<{ config: Config } | Response> {
  const config = await telegramConfig();
  if (!config) return refuse(404, "Telegram is not set up on this server.");
  const header = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  return sameSecret(header, config.secret) ? { config } : refuse(401, "Unauthorized");
}

export const POST = signedRoute({ check: fromTelegram }, async ({ config, jsonOrNull }) => {
  const update = await jsonOrNull<TgUpdate>();
  if (!update || typeof update.update_id !== "number") return { ok: true };
  try {
    await handleTelegramUpdate(update, { admin: createAdminClient(), api: telegramApi(config.token), username: config.username });
  } catch (err) {
    reportError("[telegram] update failed", update.update_id, err);
  }
  return { ok: true };
});
