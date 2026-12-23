// A stored file goes only after its row is deleted, through core
// removeStoredFile: a refused delete used to leave a row whose file was gone.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

const ALLOWED = [
  "packages/core/src/data/file-gate-client.ts", // removeStoredFile itself
  "packages/core/src/modules/documents/documents.ts", // undoes an upload whose row was never saved
  "packages/core/src/modules/recipes/photos.ts", // swaps a recipe's picture: no row goes
];

describe("stored files", () => {
  it("are removed only through removeStoredFile", () => {
    const callers = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard", "packages/core/src", "packages/ui/src", "apps/web/src", "apps/mobile/src"],
      { cwd: repoRoot, encoding: "utf8" },
    )
      .split("\n")
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => /\bgateRemoveFile\(/.test(readFileSync(path.join(repoRoot, f), "utf8")));
    expect(callers.sort()).toEqual(ALLOWED);
  });
});
