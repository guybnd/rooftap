// A module helper's brief (its stores and sums for "N to look at") loads only
// while a menu that shows it is open (HOUP-966, HOUP-979). A page that read it
// on its first draw paid for those stores at mount and redrew whole when the
// answer landed. So only the two helper-button files (whose menu rows mount on
// open) and the Assistant's own brief panel call useHelperBrief. Pages use
// useHelperOn plus HelperMenuItem, HelperMenuRow, HelperActionMenu or
// WithHelperEntry.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

const ALLOWED = new Set([
  "packages/core/src/use-helper-brief.ts",
  "apps/web/src/components/helper-button.tsx",
  "apps/mobile/src/components/helper-button.tsx",
  "apps/web/src/app/assistant/helper-brief.tsx",
  "apps/mobile/src/features/assistant/helper-brief.tsx",
]);

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f));
}

describe("helper brief reads", () => {
  it("happen only in the helper menus and the Assistant's brief panel", () => {
    const found: string[] = [];
    for (const file of sourceFiles()) {
      if (ALLOWED.has(file)) continue;
      readFileSync(path.join(repoRoot, file), "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (/\buseHelperBrief\s*\(/.test(line)) found.push(`${file}:${i + 1}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("keep useHelperEntry private to helper-button, so no page can read the brief at mount", () => {
    for (const file of ["apps/web/src/components/helper-button.tsx", "apps/mobile/src/components/helper-button.tsx"]) {
      expect(readFileSync(path.join(repoRoot, file), "utf8")).not.toMatch(/export\s+(function\s+useHelperEntry|\{[^}]*\buseHelperEntry\b)/);
    }
  });
});
