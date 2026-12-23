// One way out of the app on every platform (HOUP-1086): a session ends only
// next to core leaveDevice, and a fetched household shows only after core
// arriveOnDevice. A second sign-out button that skips them would leave the
// last person's notifications and saved answers on a shared device again.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_FILE_CACHES } from "./device-person-web";

const REPO = join(__dirname, "../../../..");
const ROOTS = ["apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src"];

const files = ROOTS.flatMap((root) =>
  readdirSync(join(REPO, root), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => join(root, f)),
).map((path) => ({ path: relative(REPO, join(REPO, path)).replaceAll("\\", "/"), text: readFileSync(join(REPO, path), "utf8") }));
const using = (re: RegExp) => files.filter((f) => re.test(f.text)).map((f) => f.path).sort();

describe("signing out goes through one door", () => {
  it("ends a session only where the device is cleaned up first", () => {
    expect(using(/authGateway\.signOut\(/)).toEqual([
      "apps/mobile/src/lib/supabase-client.ts",
      // Another Google account came back from Connect calendar; arriveOnDevice cleans up at the next sign-in.
      "apps/web/src/app/(auth)/calendar-callback/route.ts",
      "apps/web/src/app/(auth)/logout/route.ts", // reached only from SignOutForm, below
      "apps/web/src/components/delete-account-settings.tsx",
    ]);
    for (const path of ["apps/mobile/src/lib/supabase-client.ts", "apps/web/src/components/delete-account-settings.tsx"]) {
      const { text } = files.find((f) => f.path === path)!;
      expect(text.indexOf("await leaveDevice()"), path).toBeGreaterThan(-1);
      expect(text.indexOf("await leaveDevice()"), path).toBeLessThan(text.indexOf("authGateway.signOut("));
    }
  });

  it("posts to /logout only from SignOutForm", () => {
    expect(using(/action="\/logout"|["'`]\/logout["'`]/).filter((p) => p !== "apps/web/src/middleware.ts")).toEqual(["apps/web/src/components/sign-out-form.tsx"]);
  });

  it("shows a fetched household only after arriveOnDevice", () => {
    const readers = using(/await fetchGroupData\(/);
    expect(readers).toEqual(["apps/mobile/src/lib/data-cache.tsx", "apps/web/src/lib/data-cache.tsx"]);
    for (const path of readers) {
      const text = files.find((f) => f.path === path)!.text;
      const after = text.slice(text.indexOf("await fetchGroupData("));
      const arrive = after.indexOf("await arriveOnDevice(");
      expect(arrive, path).toBeGreaterThan(-1);
      expect(arrive, path).toBeLessThan(after.indexOf("setCurrentUserId(result.currentUserId)"));
      expect(arrive, path).toBeLessThan(after.indexOf("setGroup(nextGroup)") === -1 ? after.indexOf("setGroup(result.group)") : after.indexOf("setGroup(nextGroup)"));
      // Someone who signed out while the fetch ran: nothing of it is shown or kept.
      const drop = after.indexOf("if (dropped()) return;", arrive);
      expect(after, path).toContain("hasLeftDevice(result.currentUserId)");
      expect(drop, path).toBeGreaterThan(arrive);
      expect(drop, path).toBeLessThan(after.indexOf("setCurrentUserId(result.currentUserId)"));
    }
  });

  it("names every saved copy through cacheScope", () => {
    const store = files.find((f) => f.path === "packages/core/src/data/create-group-store.ts")!.text;
    expect(store).toContain("env.getPersistConfig(storageName, scope)");
    expect(store).toContain("const scope = cacheScope(groupId);");
    // Looks for unsent changes in the copy the store itself would open.
    const starter = files.find((f) => f.path === "packages/core/src/data/synced-stores.ts")!.text;
    expect(starter).toContain("pendingOnDevice(store$.storageName, cacheScope(groupId))");
    // Every place that names a copy, by the `scope` above: opening a list, looking for unsent changes, saving one unopened.
    expect(store.match(/(?:getPersistConfig|pendingOnDevice|env\.saveCopy)\(storageName, \w+/g)).toEqual([
      "getPersistConfig(storageName, scope",
      "pendingOnDevice(storageName, scope",
      "env.saveCopy(storageName, scope",
      "getPersistConfig(storageName, scope",
    ]);
    expect(using(/getPersistConfig\(/)).toEqual([
      "apps/mobile/src/lib/legend/environment.ts",
      "apps/web/src/lib/legend/environment.ts",
      "packages/core/src/data/create-group-store.ts",
      "packages/core/src/data/store-environment.ts",
    ]);
  });
});

describe("the page caches a sign-out clears", () => {
  it("keeps only the app's own files", () => {
    const keeps = (name: string) => APP_FILE_CACHES.some((re) => re.test(name));
    for (const name of ["serwist-precache-v2-https://x/", "static-js-assets", "static-font-assets", "next-static-js-assets", "google-fonts-webfonts"]) expect(keeps(name), name).toBe(true);
    for (const name of ["pages", "pages-rsc", "pages-rsc-prefetch", "others", "apis", "next-data", "static-data-assets", "static-image-assets", "supabase-api-cache", "supabase-storage-cache", "cross-origin", "share-target-files"]) expect(keeps(name), name).toBe(false);
  });
});
