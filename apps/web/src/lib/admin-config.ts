import { envValue, envRecord } from "@/lib/env";
import { AI_CATALOG, AI_SETTINGS_KEY, cleanAiServerSettings, isBuiltInProvider, parseModelRef, type AiServerSettings } from "@homeup/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { canStoreHouseholdKeys, decryptHouseholdKey, encryptHouseholdKey } from "@/lib/ai/household-keys";

// HOUP-25: owner-editable third-party API keys, stored server-side in the
// service-role-only `admin_config` table (zero client RLS — mirrors
// personal_access_tokens). resolveServerKey() is the read path every
// consumer should use: it prefers the stored value and falls back to
// envRecord(), so an empty table reproduces today's behavior exactly.

// Security audit (2026-10-22): values are encrypted at rest with
// HOUSEHOLD_KEYS_SECRET (AES-256-GCM, the same helper as households' own AI
// keys), so a database backup alone does not give away the server's API
// keys. Without the secret, values stay in clear text as before. A value
// that this server's secret can't read counts as unset, so .env applies.
const ENCRYPTED_PREFIX = "enc:";

export function sealAdminConfigValue(value: string): string {
  return canStoreHouseholdKeys() ? ENCRYPTED_PREFIX + encryptHouseholdKey(value) : value;
}

export function openAdminConfigValue(stored: string | null | undefined): string | undefined {
  if (stored == null) return undefined;
  if (!stored.startsWith(ENCRYPTED_PREFIX)) return stored;
  return decryptHouseholdKey(stored.slice(ENCRYPTED_PREFIX.length)) ?? undefined;
}

// Values saved before encryption existed are sealed the first time they are read.
async function sealLegacyValues(admin: SupabaseClient, rows: { key: string; value: string | null }[]): Promise<void> {
  if (!canStoreHouseholdKeys()) return;
  const legacy = rows.filter((r) => r.value != null && !r.value.startsWith(ENCRYPTED_PREFIX));
  for (const row of legacy) {
    try {
      await admin
        .from("admin_config")
        .update({ value: sealAdminConfigValue(row.value as string) })
        .eq("key", row.key)
        .eq("value", row.value as string);
    } catch {
      // Best effort: the clear value still works and is sealed on its next save.
    }
  }
}

export async function getAdminConfigValue(key: string): Promise<string | undefined> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("admin_config")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  if (data?.value != null) await sealLegacyValues(admin, [{ key, value: data.value }]);
  return openAdminConfigValue(data?.value);
}

// Throws when the write fails, so a caller never reports a key as saved that
// the database refused (a missing table, a bad service-role key).
export async function setAdminConfigValue(key: string, value: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("admin_config")
    .upsert({ key, value: sealAdminConfigValue(value), updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/**
 * resolveServerKey for several keys in one query, as a lookup. For callers
 * that would otherwise read admin_config once per key in a row (each a round
 * trip to the database).
 */
export async function resolveServerKeys(keys: readonly string[]): Promise<(key: string) => Promise<string | undefined>> {
  const admin = createAdminClient();
  const { data } = await admin.from("admin_config").select("key, value").in("key", [...keys]);
  const rows = (data ?? []) as { key: string; value: string | null }[];
  await sealLegacyValues(admin, rows);
  const stored = new Map(rows.map((r) => [r.key, openAdminConfigValue(r.value)]));
  return async (key) => stored.get(key) ?? envValue(key);
}

export async function resolveServerKey(key: string): Promise<string | undefined> {
  const stored = await getAdminConfigValue(key);
  return stored ?? envValue(key);
}

// HOUP-43: which provider handles a given parse type. `AI_PARSING_PROVIDER`
// is a single owner-facing setting that applies to all parse types — when
// unset (or an unrecognized value), each type falls back to its historical
// provider so an untouched install behaves exactly as it did before this
// setting existed.
export type ParsingType = "listing" | "receipt" | "recipe" | "event" | "bins" | "summary" | "document";
export type ParsingProvider = "openai" | "openrouter" | "gemini" | "anthropic";

const KNOWN_PROVIDERS = new Set<string>(["openai", "openrouter", "gemini", "anthropic"]);

const LEGACY_PROVIDER: Record<ParsingType, ParsingProvider> = {
  listing: "openai",
  receipt: "openai",
  recipe: "gemini",
  event: "gemini",
  bins: "gemini",
  summary: "gemini",
  document: "gemini",
};

/** The server's AI settings (Settings > AI providers); empty when never saved. */
export async function loadAiServerSettings(): Promise<AiServerSettings> {
  return cleanAiServerSettings(await getAdminConfigValue(AI_SETTINGS_KEY));
}

/** The operator's model for AI reads, when it is a built-in one that can do them. */
export function readsModelRef(settings: AiServerSettings): { provider: ParsingProvider; model: string } | null {
  const ref = parseModelRef(settings.defaults.reads);
  if (!ref || !isBuiltInProvider(ref.provider)) return null;
  const model = AI_CATALOG[ref.provider].models.find((m) => m.id === ref.model);
  return model?.reads ? { provider: ref.provider, model: model.id } : null;
}

/** Which model an AI read on this provider uses: the operator's pick when it is on that provider, else the provider's default. */
export async function resolveReadsModel(provider: ParsingProvider, settings?: AiServerSettings): Promise<string> {
  const picked = readsModelRef(settings ?? (await loadAiServerSettings()));
  return picked?.provider === provider ? picked.model : AI_CATALOG[provider].defaults.reads;
}

export async function resolveParsingProvider(type: ParsingType, settings?: AiServerSettings): Promise<ParsingProvider> {
  // The AI providers panel's pick for AI reads wins over the older single switch.
  const picked = readsModelRef(settings ?? (await loadAiServerSettings()));
  if (picked) return picked.provider;
  const configured = await getAdminConfigValue("AI_PARSING_PROVIDER");
  if (configured && KNOWN_PROVIDERS.has(configured)) return configured as ParsingProvider;
  return LEGACY_PROVIDER[type];
}
