// Every workspace's tests share one time limit (HOUP-1140).
//
// Tests that read the whole source tree take a few seconds on an idle machine
// and four to five times longer when several CI jobs share it. Under vitest's
// own 5 second limit, or a limit someone picked for one test, a good change
// then fails on the clock. So the limit is set once, in
// packages/config/vitest-limits.mjs, high enough that only a hang reaches it:
// every vitest config spreads it, and no test or hook sets its own.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { testLimits } from "@homeup/config/vitest-limits.mjs";

const repoRoot = path.resolve(__dirname, "../../../..");
const read = (file: string) => readFileSync(path.join(repoRoot, file), "utf8");
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps", "packages", "scripts"], {
  cwd: repoRoot,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
}).split("\n");

const TESTS = new Set(["it", "test", "describe", "suite"]);
const HOOKS = new Set(["beforeAll", "beforeEach", "afterAll", "afterEach"]);

/** `it`, for `it(...)`, `it.skipIf(x)(...)`, `it.each(rows)(...)` and the like. */
function rootName(node: ts.Expression): string {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node) || ts.isCallExpression(node)) return rootName(node.expression);
  if (ts.isTaggedTemplateExpression(node)) return rootName(node.tag);
  return "";
}

const isFunction = (node: ts.Node) => ts.isArrowFunction(node) || ts.isFunctionExpression(node);
const keyOf = (p: ts.ObjectLiteralElementLike) => (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : "");
const hasKey = (node: ts.Node, keys: string[]) => ts.isObjectLiteralExpression(node) && node.properties.some((p) => keys.includes(keyOf(p)));

/** The lines where a test, a hook or `vi.setConfig` sets its own time limit. */
function ownLimits(file: string, source: string): number[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const root = rootName(node.expression);
      const args = [...node.arguments];
      const own =
        TESTS.has(root) || HOOKS.has(root)
          ? // A limit follows the function, is a bare number, or sits in an options object.
            args.some((a, i) => i > 0 && (isFunction(args[i - 1]!) || ts.isNumericLiteral(a) || hasKey(a, ["timeout"])))
          : root === "vi" && args.some((a) => hasKey(a, ["testTimeout", "hookTimeout"]));
      if (own) lines.push(tree.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return lines;
}

describe("test time limits", () => {
  it("are far above what a busy machine needs", () => {
    expect(testLimits.testTimeout).toBeGreaterThanOrEqual(60_000);
    expect(testLimits.hookTimeout).toBeGreaterThanOrEqual(60_000);
  });

  it("come from the shared limit in every vitest config", () => {
    const configs = files.filter((f) => /(^|\/)vitest\.([\w-]+\.)?config\.\w+$/.test(f));
    expect(configs.length).toBeGreaterThanOrEqual(5);
    const offenders = configs.filter((f) => {
      const source = read(f);
      return !source.includes("@homeup/config/vitest-limits.mjs") || !/^\s*\.\.\.testLimits,$/m.test(source) || /\b(testTimeout|hookTimeout)\b/.test(source);
    });
    expect(offenders, "Spread `...testLimits` from @homeup/config/vitest-limits.mjs into `test`, and set no other limit.").toEqual([]);
  });

  // Vitest gives a worker 60 seconds to start and has no setting for it. On a
  // full CI machine a good run failed on that (HOUP-1161), so a patch in
  // patches/ raises it. A new vitest version needs the patch again.
  it("cover the start of a vitest worker too", () => {
    const dir = path.join(repoRoot, "node_modules/vitest/dist/chunks");
    const limits = readdirSync(dir)
      .filter((f) => f.endsWith(".js"))
      .flatMap((f) => [...readFileSync(path.join(dir, f), "utf8").matchAll(/^const (?:WORKER_)?START_TIMEOUT = ([\de_]+);/gm)])
      .map((m) => Number(m[1]!.replaceAll("_", "")));
    expect(limits, "Patch vitest's own start limits to the shared one: see patches/vitest+*.patch.").toEqual([testLimits.testTimeout, testLimits.testTimeout]);
  });

  it("are never set by one test or hook", () => {
    const tests = files.filter((f) => /\.test\.[cm]?[jt]sx?$/.test(f));
    expect(tests.length).toBeGreaterThan(100);
    const offenders = tests.flatMap((f) => ownLimits(f, read(f)).map((line) => `${f}:${line}`));
    expect(offenders, "Drop the test's own limit: the shared one already allows for a busy machine.").toEqual([]);
  });

  it("finds each way a test can set its own", () => {
    const own = (source: string) => ownLimits("a.test.ts", source).length;
    expect(own("it('a', () => {}, 5000)")).toBe(1);
    expect(own("it('a', async () => {}, LIMIT)")).toBe(1);
    expect(own("it.skipIf(x)('a', () => {}, 5000)")).toBe(1);
    expect(own("it('a', run, 5000)")).toBe(1);
    expect(own("beforeAll(setup, 5000)")).toBe(1);
    expect(own("it('a', { timeout: 5000 }, () => {})")).toBe(1);
    expect(own("beforeAll(async () => {}, 5000)")).toBe(1);
    expect(own("vi.setConfig({ testTimeout: 5000 })")).toBe(1);
    expect(own("it('a', async () => { await vi.waitFor(() => {}, { timeout: 5000 }); await poll(() => true, 5000); })")).toBe(0);
    expect(own("it.each([1, 2])('a', (n) => {})")).toBe(0);
  });
});
