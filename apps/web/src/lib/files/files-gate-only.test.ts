import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { checkBaseline } from "../../../../../scripts/guard-baseline.mjs";
import { FILES_GATE_BASELINE } from "./files-gate-baseline";

// Only the file gate reaches file storage (HOUP-848, .docs/r2-storage.md).
//
// In R2 our server is the only lock on a file, so a route or screen that
// signs a link or calls Supabase Storage itself can skip the household and
// "Just me" checks; the Dec 11 2026 audit found one that did. This test
// counts storage calls (Supabase `storage.from(`, signed URL calls, S3/R2
// presigning, and imports of the R2 helpers) in every app and package file.
// The gate's own folder and the signing helpers may have them; files still
// waiting to move are in files-gate-baseline.ts, which only shrinks: lower an
// entry when you fix one. A stale entry only warns (scripts/guard-baseline.mjs),
// so merge order cannot break main.

const repoRoot = path.resolve(__dirname, "../../../../..");
const ROOTS = ["apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src"];
const ALLOWED = [/^apps\/web\/src\/lib\/files\//, /^apps\/web\/src\/lib\/r2-(?:storage\.ts|sign\.mjs)$/, /^apps\/mobile\/src\/test\//];
const STORAGE_CALL =
  /storage\s*\.from\(|presign(?:R2|S3)\(|createSigned(?:Upload)?Urls?\(|uploadToSignedUrl\(|from\s+["'][^"']*r2-(?:storage|sign)(?:\.mjs)?["']/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

function storageCalls(): Record<string, number> {
  const found: Record<string, number> = {};
  for (const root of ROOTS) {
    for (const file of walk(path.join(repoRoot, root))) {
      const rel = path.relative(repoRoot, file).split(path.sep).join("/");
      if (ALLOWED.some((re) => re.test(rel))) continue;
      const n = readFileSync(file, "utf8").match(STORAGE_CALL)?.length ?? 0;
      if (n) found[rel] = n;
    }
  }
  return found;
}

describe("only the file gate reaches storage", () => {
  const found = storageCalls();

  it("no new file talks to storage itself, and no listed file gains storage calls", () => {
    checkBaseline({
      name: "FILES_GATE_BASELINE (files-gate-baseline.ts)",
      counts: found,
      baseline: FILES_GATE_BASELINE,
      fix: "Ask for files through the file gate (apps/web/src/lib/files/gate.ts) or core's file seam",
    });
  });
});
