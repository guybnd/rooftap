// Settings and device preferences go through one door each (HOUP-865,
// settings gateway, epic HOUP-859).
//
// - Account settings: a client writes user_settings only through core
//   saveUserSettings (module-settings.ts), so the upsert shape, the
//   updated_at stamp and the error handling live in one place. Server code
//   (API routes, the Assistant's tools, *-server files) may write with the
//   admin client.
// - Device preferences on the web: only the adapter in lib/local-prefs-web.ts
//   touches localStorage; everything else names a key from core LOCAL_PREFS.
//   The files below keep raw localStorage for a reason given next to each.
// - On the phone, SecureStore holds secrets only. UI flags live in local prefs
//   (apps/mobile lib/local-prefs.ts), which moved the old ones out once.
//
// These lists only shrink: delete a line when you fix one. A stale line only
// warns (scripts/guard-baseline.mjs), so merge order cannot break main.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";

const repoRoot = path.resolve(__dirname, "../../../..");

function sourceFiles(...dirs: string[]): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", ...dirs], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\.tsx?$/.test(f));
}

function codeLines(file: string): string[] {
  return readFileSync(path.join(repoRoot, file), "utf8")
    .split("\n")
    .map((line) => (/^\s*(\/\/|\*|\/\*)/.test(line) ? "" : line));
}

/** Fails on a file outside `allowed` with a matching line; warns on an entry that no longer needs it. */
function checkAllowed(name: string, files: string[], pattern: RegExp, allowed: Record<string, string>, fix: string): void {
  const found = new Set<string>();
  const lines: string[] = [];
  for (const file of files) {
    codeLines(file).forEach((line, i) => {
      if (!pattern.test(line)) return;
      found.add(file);
      if (!(file in allowed)) lines.push(`${file}:${i + 1}`);
    });
  }
  checkBaseline({ name, counts: found, baseline: Object.keys(allowed), fix: `${fix}\n${lines.join("\n")}` });
}

/** Server code writes user_settings with the admin client, for any member. */
function isServerFile(file: string): boolean {
  return (
    file.startsWith("apps/web/src/app/api/") ||
    file.startsWith("apps/web/src/lib/mcp/") ||
    /-server\.tsx?$/.test(file) ||
    file.startsWith("supabase/")
  );
}

const SETTINGS_WRITER = "packages/core/src/module-settings.ts";

const LOCAL_STORAGE_ALLOWED: Record<string, string> = {
  "apps/web/src/lib/local-prefs-web.ts": "the adapter itself",
  "apps/web/src/app/layout.tsx": "theme boot script runs before any JS bundle loads",
  "apps/web/src/components/landing/site-look-context.ts": "site look boot script runs before any JS bundle loads",
  "apps/web/src/hooks/use-bulk-upload-session.ts": "an upload in progress, not a preference",
  "apps/web/src/lib/legend/data-cache-snapshot.ts": "a snapshot of synced data, not a preference",
};

const SECURE_STORE_ALLOWED: Record<string, string> = {
  "apps/mobile/src/lib/server-config.ts": "server address and keys",
  "apps/mobile/src/lib/push-registration.ts": "push token",
  "apps/mobile/src/features/settings/panels/notifications-settings.tsx": "push token",
  "apps/mobile/src/lib/secure-storage-adapter.ts": "the auth session",
  "apps/mobile/src/lib/local-prefs.ts": "moves old UI flags out of SecureStore once",
};

/** Files that use the device's key-value store directly (it is the one local prefs use). */
const KEY_VALUE_ALLOWED: Record<string, string> = {
  "packages/core/src/data/cache-person.ts": "whose the saved lists are, not a preference",
  "packages/core/src/data/create-group-store.ts": "when a list last synced",
  "apps/mobile/src/lib/legend/data-cache-snapshot.ts": "a snapshot of synced data",
  "apps/mobile/src/lib/comment-reply.ts": "which notification was already answered",
  "apps/mobile/src/lib/use-update-toasts.ts": "which app update was already announced",
  "apps/mobile/src/lib/legend/deferred-persist.ts": "the synced lists themselves",
  "apps/mobile/src/lib/legend/environment.ts": "the store itself",
  "apps/mobile/src/widgets/weather-cache.ts": "the last weather answer",
  "apps/mobile/src/widgets/widget-snapshot.ts": "what the widget draws",
  "packages/core/src/modules/costs/up-overview.ts": "the last bank totals, cleared on sign-out",
  "packages/core/src/use-notification-ask.ts": "NOTIFY_ASK_KEY, from LOCAL_PREFS",
  "packages/core/src/use-whats-new.ts": "WHATS_NEW_SEEN_KEY, from LOCAL_PREFS",
  "packages/core/src/modules/assistant/assistant-thread.ts": "the last conversations, cleared on sign-out",
};

/** Saves that don't tell the person, or tell them another way. */
const QUIET_SAVE_ALLOWED: Record<string, string> = {
  "packages/core/src/module-settings.ts": "the writer itself",
  "packages/core/src/use-user-setting.ts": "saveSetting, which says when a save failed",
  "packages/core/src/time-zone.ts": "the device's time zone: nobody chose it, and the next load saves it again",
  "apps/web/src/lib/use-section.ts": "the last used tile: nobody chose it, the next visit writes it again",
  "apps/web/src/app/groceries/page.tsx": "the sort order: a pending marker keeps it in this browser until it saved",
  "apps/web/src/components/appointment-modal.tsx": "the usual length, saved on the side of an appointment",
  "apps/mobile/src/features/appointments/appointment-modal.tsx": "the usual length, saved on the side of an appointment",
};

describe("settings gateway", () => {
  it("finds the source files", () => {
    expect(sourceFiles("apps/web/src").length).toBeGreaterThan(100);
    expect(sourceFiles("apps/mobile/src").length).toBeGreaterThan(100);
    expect(sourceFiles("packages/core/src").length).toBeGreaterThan(100);
  });

  it("writes user_settings from client code only through saveUserSettings", () => {
    const found: string[] = [];
    for (const file of sourceFiles("apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src")) {
      if (file === SETTINGS_WRITER || isServerFile(file)) continue;
      const lines = codeLines(file);
      lines.forEach((line, i) => {
        // The line and the next, so `.from(\n  "user_settings")` counts too.
        const here = `${line} ${(lines[i + 1] ?? "").trim()}`;
        if (!/\.from\(\s*["'`]user_settings["'`]\s*\)/.test(here)) return;
        const next = lines.slice(i, i + 4).join("\n");
        if (/\.(upsert|update|insert|delete)\(/.test(next)) found.push(`${file}:${i + 1}`);
      });
    }
    expect(found).toEqual([]);
  });

  it("never lets a setting fail to save in silence", () => {
    checkAllowed(
      "QUIET_SAVE_ALLOWED",
      sourceFiles("apps/web/src", "apps/mobile/src", "packages/core/src").filter((f) => !isServerFile(f)),
      /\bsaveUserSettings\(/,
      QUIET_SAVE_ALLOWED,
      "Save through useSaveSettings (each app's lib/use-save-settings.ts) or core saveSetting, and put the stored value back on false:",
    );
  });

  it("touches localStorage on the web only in the local prefs adapter", () => {
    checkAllowed("LOCAL_STORAGE_ALLOWED", sourceFiles("apps/web/src"), /\blocalStorage\s*\.|\blocalStorage\s*\[/, LOCAL_STORAGE_ALLOWED, "Name a key from core LOCAL_PREFS instead:");
  });

  it("declares every value kept in the device's key-value store, so a sign-out knows whose it is", () => {
    const files = sourceFiles("apps/web/src", "apps/mobile/src", "packages/core/src").filter(
      // A key from the registry (localPrefKey) is declared there.
      (f) => !(f in LOCAL_STORAGE_ALLOWED) && !/localPrefKey\(/.test(readFileSync(path.join(repoRoot, f), "utf8")),
    );
    checkAllowed("KEY_VALUE_ALLOWED", files, /(?:keyValue|deviceKeyValue\(\)|(?<!session)[sS]torage|\bkv)\??\.setItem(?:Sync)?\(/, KEY_VALUE_ALLOWED, "Declare the key in core LOCAL_PREFS and name it with localPrefKey:");
  });

  it("keeps only secrets in the phone's SecureStore", () => {
    checkAllowed("SECURE_STORE_ALLOWED", sourceFiles("apps/mobile/src"), /\bSecureStore\.\w+/, SECURE_STORE_ALLOWED, "Keep UI flags in local prefs (apps/mobile lib/local-prefs.ts):");
  });

  it("keeps the web's first-paint key constants equal to the registry", async () => {
    // layout.tsx's boot script and the site look read these constants before
    // any JS loads, so they must name the same keys as LOCAL_PREFS.
    const { LOCAL_PREFS } = await import("@homeup/core");
    const { DESKTOP_LAYOUT_STORAGE_KEY } = await import("@/lib/desktop-layout-key");
    const { SITE_LOOK_KEY } = await import("@/components/landing/site-look");
    const keys = Object.values(LOCAL_PREFS).map((p) => p.key);
    expect(keys).toContain(DESKTOP_LAYOUT_STORAGE_KEY);
    expect(keys).toContain(SITE_LOOK_KEY);
  });
});
