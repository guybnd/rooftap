// Page doodles (Pop graffiti) are drawn by ONE layer per app: PageGraffiti
// (apps/web components/ui/graffiti.tsx and packages/ui page-graffiti.tsx),
// which also draws them in on a page switch (core POP_GRAFFITI_IN, pick page
// "Graffiti draws in", 2026-12-20). A screen that placed or drew doodles
// itself would pop them in and miss the swipe, the fade out and the motion
// settings. Only the layers, the site's margin doodles and core may read the
// doodle shapes and spots.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

const ALLOWED = new Set([
  "apps/web/src/components/ui/graffiti.tsx",
  "packages/ui/src/components/page-graffiti.tsx",
  // The website's own margin doodles: the same shapes, not an app page.
  "apps/web/src/components/landing/doodles.tsx",
]);

const DOODLE_DATA = /\b(popGraffitiPlacements|popGraffitiShape|popGraffitiByTop|POP_GRAFFITI_LEFT|POP_GRAFFITI_RIGHT|POP_GRAFFITI_HEADERS)\b/;

function sourceFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "apps", "packages"], { cwd: repoRoot, encoding: "utf8" });
  return out
    .split("\n")
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.startsWith("packages/core/"));
}

describe("one page doodle layer", () => {
  it("only PageGraffiti (phone and web) and the site's doodles read the doodle shapes and spots", () => {
    const offenders = sourceFiles().filter((f) => !ALLOWED.has(f) && DOODLE_DATA.test(readFileSync(path.join(repoRoot, f), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("each app mounts PageGraffiti once, on the shared ground", () => {
    const mounts = sourceFiles().filter((f) => /<PageGraffiti\b/.test(readFileSync(path.join(repoRoot, f), "utf8")));
    expect(mounts.sort()).toEqual(["apps/web/src/components/app-sidebar.tsx", "packages/ui/src/components/section-glow.tsx"]);
  });
});
