// A household's plan and the rate limits are read in one place (HOUP-861,
// gateway audit): lib/limits.ts. A new billing provider or limiter then
// changes that file only. This fails `group_entitlements` or a
// rate limit call anywhere else in the web app's code. An API route that asks
// a map, address or weather service must count the call (HOUP-858).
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
          if (/["'`]group_entitlements["'`]|(_rate_limit_hit|user_call_hit|hold_document_bytes)["'`]/.test(line)) found.push(`${file}:${i + 1}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("counts every map, address and weather lookup an API route makes", () => {
    const asks = /from "@\/lib\/gateways\/(maps|overpass)"|\bopenMeteo\w*Url\(/;
    const routes = sourceFiles().filter((f) => /^apps\/web\/src\/app\/api\/.*route\.ts$/.test(f));
    const asking = routes.filter((f) => asks.test(readFileSync(path.join(repoRoot, f), "utf8")));
    expect(asking.length).toBeGreaterThan(5);
    expect(asking.filter((f) => !/await lookupRefusal\(/.test(readFileSync(path.join(repoRoot, f), "utf8")))).toEqual([]);
  });
});
