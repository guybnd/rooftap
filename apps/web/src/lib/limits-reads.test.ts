// A household's plan and the rate limits are read in one place (HOUP-861,
// gateway audit): lib/limits.ts. A new billing provider or limiter then
// changes that file only. This fails `group_entitlements` or a
// `*_rate_limit_hit` call anywhere else in the web app's code.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");
const LIMITS = "apps/web/src/lib/limits.ts";

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\.(ts|tsx|js|mjs)$/.test(f));
}

describe("plans and limits come from lib/limits.ts", () => {
  it("finds the source files", () => {
    expect(sourceFiles().length).toBeGreaterThan(100);
  });

  it("reads plans and rate limits nowhere else", () => {
    const found: string[] = [];
    for (const file of sourceFiles()) {
      if (file === LIMITS) continue;
      readFileSync(path.join(repoRoot, file), "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (/["'`]group_entitlements["'`]|_rate_limit_hit["'`]/.test(line)) found.push(`${file}:${i + 1}`);
        });
    }
    expect(found).toEqual([]);
  });
});
