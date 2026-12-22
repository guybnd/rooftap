// HOUP-1057: every way a person adds a file to Documents saves it at once,
// with no questions first, through core addNewFiles (guesses, the Filed card,
// then the server's read). A screen that calls uploadDocument itself can put a
// form in front of the upload again, as the capture sheet's "What is this?"
// and details steps did (Guy, Dec 22 2026: "why do i need all this trash
// when i just want to upload a file"). The list below only shrinks: the phone
// capture flow leaves it when it moves onto addNewFiles. A recipe's photo is
// not a document a person adds, so its upload stays.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "../../../..");
const SCAN = ["apps/web/src", "apps/mobile/src", "packages/ui/src"];
const ALLOWED = new Set([
  // The web wrapper that turns a File into core's upload input.
  "apps/web/src/lib/documents.ts",
  // Recipe photos, filed as the recipe's picture.
  "apps/web/src/lib/recipe-capture.ts",
  "apps/mobile/src/features/recipes/recipe-capture.ts",
]);
/** Shrinks only: the phone flow moves onto addNewFiles next. */
const BASELINE = new Set(["apps/mobile/src/components/documents/capture-flow.tsx"]);

function files(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules") out.push(...files(p));
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("adding a file", () => {
  it("goes through core addNewFiles on every screen", () => {
    const callers = SCAN.flatMap((d) => files(path.join(root, d)))
      .filter((f) => /\buploadDocument\(/.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(root, f).split(path.sep).join("/"))
      .filter((f) => !ALLOWED.has(f));
    const extra = callers.filter((f) => !BASELINE.has(f));
    expect(extra, "Add files through core addNewFiles (saved at once, no questions), not uploadDocument").toEqual([]);
  });
});
