// Every icon comes from one shared icon module per platform (HOUP-988).
//
// Phone: packages/ui/src/icons (import '@homeup/ui/src/icons'). Web:
// apps/web/src/components/ui/icons (import "@/components/ui/icons"). Each
// wraps the vendor glyph once in defineIcon (memo with core iconPropsEqual,
// and on the phone the className tone), so how icons draw changes in one
// place and a vendor swap touches only these folders. Nothing else imports
// lucide or phosphor.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");
const ICON_FOLDERS = ["packages/ui/src/icons/", "apps/web/src/components/ui/icons/"];
// The phone's babel plugin rewrites the icon module's lucide import into one
// file per icon; it and its test name lucide by design.
const ALLOWED = new Set([
  "apps/mobile/babel-plugin-lucide-imports.js",
  "apps/mobile/src/lib/babel-plugin-lucide-imports.test.ts",
  // Screen tests stub lucide's native module.
  "apps/mobile/src/test/screen-setup.tsx",
]);
const VENDOR = /(?:from\s*|import\s*\(\s*|require\s*\(\s*|^\s*import\s+)["'](?:lucide-react(?:-native)?|@phosphor-icons\/react|phosphor-react-native)(?:\/[^"']*)?["']/;

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps", "packages", "scripts/new-module"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs|cjs)$/.test(f) && !f.includes("node_modules"));
}

describe("icons come from the shared icon modules", () => {
  it("finds the source files", () => {
    expect(sourceFiles().length).toBeGreaterThan(500);
  });

  it("imports lucide or phosphor nowhere else", () => {
    const found: string[] = [];
    for (const file of sourceFiles()) {
      if (ALLOWED.has(file) || ICON_FOLDERS.some((d) => file.startsWith(d))) continue;
      readFileSync(path.join(repoRoot, file), "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (VENDOR.test(line)) found.push(`${file}:${i + 1}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("wraps every exported icon in defineIcon, never a raw vendor glyph", () => {
    const bad: string[] = [];
    for (const file of sourceFiles()) {
      if (!ICON_FOLDERS.some((d) => file.startsWith(d)) || /define-icon|\.test\./.test(file)) continue;
      const src = readFileSync(path.join(repoRoot, file), "utf8");
      src.split("\n").forEach((line, i) => {
        if (/^export\s+const\s/.test(line) && !/=\s*(?:\/\*\s*@__PURE__\s*\*\/\s*)?defineIcon\(/.test(line)) bad.push(`${file}:${i + 1}`);
        if (/^export\s*(?:\*|\{)[^;]*from\s*["'](?:lucide|phosphor|@phosphor)/.test(line)) bad.push(`${file}:${i + 1}`);
        // A local re-export (`export { FooGlyph as Foo }`) would skip defineIcon too.
        if (/^export\s*\{/.test(line) && !/\/index\.ts$/.test(file)) bad.push(`${file}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
