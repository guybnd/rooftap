import { reportError } from "@homeup/core";
import { appEnv, envValue } from "@/lib/env";
import { getAdminConfigValue, setAdminConfigValue } from "@/lib/admin-config";
import { RUNTIME_KEYS, BUILD_TIME_KEYS, RUNTIME_KEY_NAMES, BUILD_TIME_KEY_NAMES } from "@/lib/admin-keys";
import { operatorRoute, refuse } from "@/lib/api-route";

// HOUP-25/HOUP-242: server-operator-only status + entry for third-party API
// keys — this config is server-global, not per-group, so the gate is
// requireServerOperator() (src/lib/admin-auth.ts), not group ownership. The
// client panel self-gates on a 403 from GET (cosmetic), but the real
// boundary is this shared gate, which every verb calls before touching data
// — mirrors src/app/api/admin/parsing-provider/route.ts.

export const GET = operatorRoute({}, async () => {
  const runtimeStatus = await Promise.all(
    RUNTIME_KEYS.map(async (def) => {
      if (def.key === "GOOGLE_CLIENT_ID") {
        const [clientId, clientSecret] = await Promise.all([
          getAdminConfigValue("GOOGLE_CLIENT_ID"),
          getAdminConfigValue("GOOGLE_CLIENT_SECRET"),
        ]);
        const isSet =
          Boolean(clientId ?? appEnv.GOOGLE_CLIENT_ID) &&
          Boolean(clientSecret ?? appEnv.GOOGLE_CLIENT_SECRET);
        return { key: def.key, class: def.class, label: def.label, purpose: def.purpose, isSet };
      }
      const stored = await getAdminConfigValue(def.key);
      const isSet = Boolean(stored ?? envValue(def.key));
      return { key: def.key, class: def.class, label: def.label, purpose: def.purpose, isSet };
    })
  );

  const buildTimeStatus = BUILD_TIME_KEYS.map((def) => ({
    key: def.key,
    class: def.class,
    label: def.label,
    purpose: def.purpose,
    isSet: Boolean(envValue(def.key)),
  }));

  return { keys: [...runtimeStatus, ...buildTimeStatus] };
});

export const PUT = operatorRoute({}, async ({ json }) => {
  const { key, value } = await json<{ key?: string; value?: string }>();

  if (!key || typeof value !== "string" || !value.trim()) {
    return refuse(400, "A key and non-empty value are required");
  }

  if (BUILD_TIME_KEY_NAMES.has(key)) {
    return refuse(400, "This key is inlined at build time and cannot be set from the UI");
  }

  if (!RUNTIME_KEY_NAMES.has(key)) {
    return refuse(400, "Unknown key");
  }

  try {
    await setAdminConfigValue(key, value.trim());
  } catch (err) {
    reportError("[admin/keys] save failed", err);
    const reason = err instanceof Error ? err.message : "unknown error";
    return refuse(500, `The server couldn't store the key: ${reason}`);
  }
  return { ok: true };
});
