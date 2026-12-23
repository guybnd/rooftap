// @vitest-environment jsdom
// A test leaves nothing mounted behind. A hook that stays mounted draws again,
// or its timer fires, when the test's page is already gone: the run then fails
// with "window is not defined" though every test in it passed.
//
// packages/config/vitest-unmount.mjs takes down what Testing Library mounted
// after each test, for every test of the workspace. A test that makes its own
// React root must unmount it.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderHook } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");
const read = (file: string) => readFileSync(path.join(repoRoot, file), "utf8");
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps", "packages"], {
  cwd: repoRoot,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
}).split("\n");
const tests = files.filter((f) => /\.test\.tsx?$/.test(f));

const configs = files.filter((f) => /(^|\/)vitest\.([\w-]+\.)?config\.\w+$/.test(f));
const workspace = (file: string) => file.split("/").slice(0, 2).join("/");

describe("a test's hooks and components", () => {
  let mounted = 0;
  const useCounted = () =>
    useEffect(() => {
      mounted++;
      return () => void mounted--;
    }, []);

  it("are up while it runs", () => {
    renderHook(useCounted);
    expect(mounted).toBe(1);
  });

  it("are gone when the next one starts", () => {
    expect(mounted).toBe(0);
  });

  it("come down through the shared setup in every workspace that uses Testing Library", () => {
    const needed = new Set(tests.filter((f) => read(f).includes("@testing-library/react")).map(workspace));
    expect(needed.size).toBeGreaterThanOrEqual(3);
    const covered = new Set(configs.filter((f) => /^\s*setupFiles: \[["']@homeup\/config\/vitest-unmount\.mjs["']/m.test(read(f))).map(workspace));
    expect([...needed].filter((w) => !covered.has(w)), 'add "@homeup/config/vitest-unmount.mjs" to setupFiles').toEqual([]);
  });

  it("are unmounted by the test itself when it makes its own React root", () => {
    const own = tests.filter((f) => /\b(createRoot|hydrateRoot)\(/.test(read(f)));
    expect(own.length).toBeGreaterThan(10);
    expect(own.filter((f) => !/\bunmount\(\)/.test(read(f))), "unmount the root when the test ends, or use Testing Library").toEqual([]);
  });
});
