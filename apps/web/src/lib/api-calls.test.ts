// Calls to the app's own server go through one client (HOUP-864, gateway audit).
//
// On the web, `lib/api-client.ts` is the only place that calls `fetch("/api/...")`.
// On the phone, `lib/api-client.ts` is the only place that builds the
// `Bearer ${token}` header. So a timeout, an auth change or a move to another
// server changes one file per app. Server code that calls outside services is
// not covered here: fetch-timeouts.test.ts guards those.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

function sourceFiles(dir: string): string[] {
  return execFileSync("git", ["ls-files", dir], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\.tsx?$/.test(f));
}

function offenders(dir: string, pattern: RegExp, allowed: string): string[] {
  const found: string[] = [];
  for (const file of sourceFiles(dir)) {
    if (file === allowed) continue;
    readFileSync(path.join(repoRoot, file), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        if (pattern.test(line)) found.push(`${file}:${i + 1}`);
      });
  }
  return found;
}

describe("calls to the app's own server go through the api client", () => {
  it("finds the source files", () => {
    expect(sourceFiles("apps/web/src").length).toBeGreaterThan(100);
    expect(sourceFiles("apps/mobile/src").length).toBeGreaterThan(100);
  });

  it("web: no raw fetch to /api outside lib/api-client.ts", () => {
    // A bare `fetch(` (not `api.fetch(`) whose first argument starts with /api.
    const found = offenders("apps/web/src", /(^|[^.\w])fetch\(\s*["'`]\/api/, "apps/web/src/lib/api-client.ts");
    expect(found).toEqual([]);
  });

  it("web: browser code fetches only through the api client", () => {
    // A path held in a variable gets past the test above, so every
    // 'use client' file is checked for any bare `fetch(`. Files listed here
    // fetch an address that is not this server's.
    const OTHER_ADDRESSES = new Set([
      "apps/web/src/app/apartment/new/page.tsx", // a listing's PDF by its signed URL
      "apps/web/src/components/documents/use-document-actions.ts", // a document's signed URL, to download or share
      "apps/web/src/lib/document-storage-env.ts", // uploads to the file store's signed upload URL
    ]);
    const found: string[] = [];
    for (const file of sourceFiles("apps/web/src")) {
      if (file === "apps/web/src/lib/api-client.ts" || OTHER_ADDRESSES.has(file)) continue;
      const src = readFileSync(path.join(repoRoot, file), "utf8");
      if (!/^\s*["']use client["']/.test(src)) continue;
      src.split("\n").forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        if (/(^|[^.\w])fetch\(/.test(line)) found.push(`${file}:${i + 1}`);
      });
    }
    expect(found).toEqual([]);
  });

  it("phone: no hand-built Bearer header outside lib/api-client.ts", () => {
    const found = offenders("apps/mobile/src", /Bearer \$\{/, "apps/mobile/src/lib/api-client.ts");
    expect(found).toEqual([]);
  });
});
