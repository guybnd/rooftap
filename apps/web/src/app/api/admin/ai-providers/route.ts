import { reportError } from "@homeup/core";
import {
  AI_CATALOG,
  AI_PROVIDER_ORDER,
  AI_SETTINGS_KEY,
  allAiModels,
  cleanAiServerSettings,
  customProviderKeyName,
  isBuiltInProvider,
  type AiProvidersStatus,
} from "@homeup/core";
import { getAdminConfigValue, loadAiServerSettings, resolveServerKey, setAdminConfigValue } from "@/lib/admin-config";
import { usable } from "@/lib/assistant/provider";
import { operatorRoute, refuse } from "@/lib/api-route";

// Settings > AI providers: the server operator's keys, custom providers,
// the models households may pick and the model for each job (core
// ai-providers.ts). Server-global, so gated like admin/keys: operators only.

async function status(): Promise<AiProvidersStatus> {
  const settings = await loadAiServerSettings();
  const builtIn = await Promise.all(
    AI_PROVIDER_ORDER.map(async (id) => {
      const p = AI_CATALOG[id];
      return { id, label: p.label, builtIn: true, keyName: p.keyName, keyUrl: p.keyUrl, baseURL: null, isSet: !!(await usable(resolveServerKey, p.keyName)) };
    })
  );
  const custom = await Promise.all(
    settings.custom.map(async (c) => {
      const keyName = customProviderKeyName(c.id);
      return { id: c.id, label: c.label, builtIn: false, keyName, keyUrl: null, baseURL: c.baseURL, isSet: !!(await getAdminConfigValue(keyName))?.trim() };
    })
  );
  return { settings, providers: [...builtIn, ...custom], models: allAiModels(settings) };
}

export const GET = operatorRoute({}, async () => {
  return await status();
});

/**
 * Body: `{ settings }` to replace the AI settings (anything invalid is
 * dropped), or `{ key: { provider, value } }` to store a provider's key.
 * A custom provider's key may be cleared with an empty value.
 */
export const PUT = operatorRoute({}, async ({ jsonOrNull }) => {
  const body = await jsonOrNull<{ settings?: unknown; key?: { provider?: unknown; value?: unknown } }>();
  if (!body) return refuse(400, "Nothing to save");

  try {
    if (body.settings !== undefined) {
      const before = await loadAiServerSettings();
      const next = cleanAiServerSettings(body.settings);
      await setAdminConfigValue(AI_SETTINGS_KEY, JSON.stringify(next));
      // A removed custom provider's key goes with it.
      for (const gone of before.custom.filter((c) => !next.custom.some((n) => n.id === c.id))) {
        await setAdminConfigValue(customProviderKeyName(gone.id), "");
      }
    }
    if (body.key) {
      const provider = typeof body.key.provider === "string" ? body.key.provider : "";
      const value = typeof body.key.value === "string" ? body.key.value.trim() : "";
      if (isBuiltInProvider(provider)) {
        if (!value) return refuse(400, "Paste a key first");
        await setAdminConfigValue(AI_CATALOG[provider].keyName, value);
      } else {
        const settings = await loadAiServerSettings();
        if (!settings.custom.some((c) => c.id === provider)) return refuse(400, "Unknown provider");
        await setAdminConfigValue(customProviderKeyName(provider), value);
      }
    }
  } catch (err) {
    reportError("[admin/ai-providers] save failed", err);
    const reason = err instanceof Error ? err.message : "unknown error";
    return refuse(500, `The server couldn't save that: ${reason}`);
  }
  return await status();
});
