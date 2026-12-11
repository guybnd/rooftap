// Sign-in goes through one door (HOUP-863, gateway audit): core's
// `authGateway` (packages/core/src/auth/gateway.ts). Another sign-in
// provider then changes that file only. This fails a direct Supabase Auth
// call (`x.auth.getUser()`, `x.auth.admin.createUser()`, ...) anywhere else
// in the apps or packages.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");
const GATEWAY = "packages/core/src/auth/gateway.ts";

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src", "apps/mobile/src", "packages"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes("node_modules"));
}

/** Ways code reaches Supabase Auth: a call on `.auth` (also `?.` or split over
 * two lines), `.auth` handed on as a value, or `{ auth }` taken from a client. */
const AUTH_USE: readonly RegExp[] = [
  /\.auth\??\.\s*(admin\??\.)?[a-zA-Z]+\s*\(/,
  /(?<!keys\??)\.auth\s*[,);]/, // not a web push subscription's keys.auth
  /\{\s*auth\s*[,}]/,
];

describe("sign-in calls go through authGateway", () => {
  it("finds the source files", () => {
    expect(sourceFiles().length).toBeGreaterThan(500);
  });

  it("calls Supabase Auth nowhere else", () => {
    const found: string[] = [];
    for (const file of sourceFiles()) {
      if (file === GATEWAY) continue;
      const lines = readFileSync(path.join(repoRoot, file), "utf8").split("\n");
      lines.forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        // The line and the start of the next, so `client.auth\n  .getUser()` counts.
        const text = `${line} ${(lines[i + 1] ?? "").trim()}`;
        if (AUTH_USE.some((re) => re.test(text))) found.push(`${file}:${i + 1}`);
      });
    }
    expect(found).toEqual([]);
  });
});
