// A page with nothing to draw yet returns SkeletonPage or LoadingPage
// (packages/ui page-loading.tsx, web components/ui/page-loading.tsx). Those say
// "Not saved on this device yet" when the server is out of reach. A page with
// its own spinner or "Loading" text spun for ever offline (HOUP-1116).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

// Pages that wait for something other than saved data.
const ALLOWED = new Set([
  "apps/mobile/src/app/callback.tsx", // sign-in in progress
  "apps/mobile/src/app/recipes/new.tsx", // moves straight to Recipes
  "apps/web/src/app/share-target/page.tsx", // takes in a shared file
]);

// The whole of the Cars, Places and Contacts pages.
const LIST_PAGES = ["apps/mobile/src/components/record-list-page.tsx", "apps/web/src/components/record-list-page.tsx"];

/** A return whose whole output is a spinner or the word Loading inside wrappers. */
const OWN_WAIT = /return\s*\(?\s*(?:<(?:View|ScreenBackground|SafeAreaView|div|main|section)\b[^>]*>\s*)+(?:<Text\b[^>]*>\s*|<p\b[^>]*>\s*|<span\b[^>]*>\s*)?(?:<ActivityIndicator\b[^>]*\/>|<Loader2Icon\b[^>]*\/>|Loading(?:…|\.\.\.))/;

export const hasOwnWait = (source: string) => OWN_WAIT.test(source);

describe("a page that waits says when it has nothing saved", () => {
  it("catches a hand-written wait", () => {
    expect(hasOwnWait('return (\n <ScreenBackground className="x">\n <ActivityIndicator />\n </ScreenBackground>\n);')).toBe(true);
    expect(hasOwnWait('return <div className="p-6">Loading…</div>;')).toBe(true);
    expect(hasOwnWait("return <LoadingPage />;")).toBe(false);
  });

  it("no screen draws its own", () => {
    const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps/mobile/src/app", "apps/web/src/app", ...LIST_PAGES], { cwd: repoRoot, encoding: "utf8" });
    const bad = out
      .split("\n")
      .filter((f) => f.endsWith(".tsx") && !/\.test\.tsx$/.test(f) && !ALLOWED.has(f))
      .filter((f) => {
        try {
          return hasOwnWait(readFileSync(path.join(repoRoot, f), "utf8"));
        } catch {
          return false; // deleted in the working tree
        }
      });
    expect(bad, "return <LoadingPage /> or <SkeletonPage /> instead").toEqual([]);
  });
});
