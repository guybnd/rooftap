// The web app reads its settings from one file (HOUP-860, gateway audit).
//
// `lib/env.ts` is the only place in apps/web/src that touches `process.env`,
// so moving to another host or a secrets manager, or renaming a setting,
// changes one file. And only `lib/env.ts` and `lib/hosting/` know the host is
// Vercel (VERCEL, VERCEL_GIT_COMMIT_SHA). `process.env.NODE_ENV` stays a plain
// read: the bundler folds it into a constant.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\.tsx?$/.test(f));
}

function offenders(pattern: RegExp, allowed: (file: string) => boolean): string[] {
  const found: string[] = [];
  for (const file of sourceFiles()) {
    if (allowed(file)) continue;
    readFileSync(path.join(repoRoot, file), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        if (pattern.test(line)) found.push(`${file}:${i + 1}`);
      });
  }
  return found;
}

describe("settings come from lib/env.ts", () => {
  it("finds the source files", () => {
    expect(sourceFiles().length).toBeGreaterThan(100);
  });

  it("reads process.env nowhere else", () => {
    expect(offenders(/process\.env(?!\.NODE_ENV\b)/, (f) => f === "apps/web/src/lib/env.ts")).toEqual([]);
  });

  it("names the host's own settings only in lib/env.ts and lib/hosting/", () => {
    expect(
      offenders(/\bVERCEL(_[A-Z_]+)?\b/, (f) => f === "apps/web/src/lib/env.ts" || f.startsWith("apps/web/src/lib/hosting/")),
    ).toEqual([]);
  });
});
