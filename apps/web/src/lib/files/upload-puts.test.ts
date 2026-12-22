// Every upload PUT goes through core's file gate client (HOUP-1051).
//
// A browser that blocks an upload (the file store's CORS rules leave the web
// address out) answers only "Failed to fetch", and Documents showed exactly
// that. The client's one PUT turns such a failure into a clear message and a
// report. An app's `putFile` called anywhere else would skip that, so only
// the client may name it, besides the interface and the two apps' uploaders.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../../..");

describe("upload PUTs", () => {
  it("only core's file gate client calls putFile", () => {
    const allowed = [
      "apps/mobile/src/lib/document-storage-env.ts",
      "apps/web/src/lib/document-storage-env.ts",
      "packages/core/src/data/file-gate-client.ts",
      "packages/core/src/modules/documents/document-storage.ts",
    ];
    const files = execFileSync("git", ["ls-files", "packages", "apps"], { cwd: repoRoot, encoding: "utf8" })
      .split("\n")
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f));
    const named = files.filter((f) => /\bputFile\b/.test(readFileSync(path.join(repoRoot, f), "utf8")));
    expect(named.filter((f) => !allowed.includes(f))).toEqual([]);
  });
});
