// Errors and toasts go through one gateway each (HOUP-867, gateway audit).
// - A caught error is reported with core reportError (packages/core/src/report.ts),
//   never console.error, so one sink decides where reports go.
// - A web toast comes from lib/toast.ts, never the toast library itself, so a
//   swap changes that file and the one <Toaster> mount in app/layout.tsx.
// - A catch that does nothing says why in a comment. Older silent catches are
//   in errors-gateway-baseline.ts, a list that only shrinks.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SILENT_CATCH_BASELINE } from "./errors-gateway-baseline";

const repoRoot = path.resolve(__dirname, "../../../..");
const REPORT = "packages/core/src/report.ts";
// Perf traces print through console.error on purpose: only it reaches logcat in a
// release build. They are not errors, so they never go to an error sink.
const TRACE_FILES = new Set(["apps/mobile/src/lib/perf-log.ts"]);
const TOAST_FILES = new Set(["apps/web/src/lib/toast.ts", "apps/web/src/app/layout.tsx"]);
const SILENT_CATCH =
  /catch\s*(\(\s*\w*\s*(:\s*\w+\s*)?\))?\s*\{\s*\}|\.catch\(\s*(\(\s*\w*\s*(:\s*\w+\s*)?\)|\w+)\s*=>\s*(\{\s*\}|undefined|null|void 0|false|\[\s*\])\s*\)/g;

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src"], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f) && !/\.test\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f));
}

const read = (file: string) => readFileSync(path.join(repoRoot, file), "utf8");

describe("errors and toasts go through their gateways", () => {
  it("finds the source files", () => {
    expect(sourceFiles().length).toBeGreaterThan(500);
    expect(sourceFiles()).toContain(REPORT);
  });

  it("reports errors with reportError, never console.error", () => {
    const found: string[] = [];
    for (const file of sourceFiles()) {
      if (file === REPORT || TRACE_FILES.has(file)) continue;
      read(file)
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (/\bconsole\s*(\?\.|\.)\s*error\b|\bconsole\s*\[\s*["'`]error/.test(line)) found.push(`${file}:${i + 1}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("imports the toast library only in lib/toast.ts and the Toaster mount", () => {
    const found = sourceFiles().filter(
      (file) => !TOAST_FILES.has(file) && /from\s+["']sonner["']|(require|import)\(\s*["']sonner["']\s*\)/.test(read(file)),
    );
    expect(found).toEqual([]);
  });

  it("adds no silent catch outside the shrinking baseline", () => {
    const over: string[] = [];
    const counts = new Map<string, number>();
    for (const file of sourceFiles()) {
      const n = (read(file).match(SILENT_CATCH) ?? []).length;
      if (n) counts.set(file, n);
      const allowed = SILENT_CATCH_BASELINE[file] ?? 0;
      if (n > allowed) over.push(`${file}: ${n} silent catches, baseline ${allowed}. Report it or say in a comment why it stays quiet.`);
    }
    expect(over).toEqual([]);
    const stale = Object.entries(SILENT_CATCH_BASELINE)
      .filter(([file, allowed]) => (counts.get(file) ?? 0) < allowed)
      .map(([file, allowed]) => `${file}: baseline ${allowed}, now ${counts.get(file) ?? 0}. Lower its number.`);
    expect(stale).toEqual([]);
  });

  it("the silent-catch check sees the shapes it means", () => {
    const hits = ["try { a() } catch {}", "try { a() } catch (e) { }", "p.catch(() => {})", "p.catch(() => undefined)", "p.catch((_e) => null)", "p.catch((e: unknown) => {})", "p.catch(_ => false)", "p.catch(() => [])"];
    for (const code of hits) expect(code.match(SILENT_CATCH)?.length, code).toBe(1);
    expect("try { a() } catch { // the cache is optional\n}".match(SILENT_CATCH)).toBeNull();
  });

  it("the console check sees every way to reach console.error", () => {
    const re = /\bconsole\s*(\?\.|\.)\s*error\b|\bconsole\s*\[\s*["'`]error/;
    for (const code of ["console.error(x)", "p.catch(console.error)", "const log = console.error", "console?.error(x)", 'console["error"](x)']) {
      expect(re.test(code), code).toBe(true);
    }
    expect(re.test("console.warn(x)")).toBe(false);
  });
});
