// The shared shrink-only baseline check (scripts/guard-baseline.mjs). A count
// above its baseline, or a key with no entry, fails. A count below its
// baseline only warns, so two green PRs that merge in either order keep main
// green.
import { describe, expect, it, vi } from "vitest";
import { checkBaseline, compareBaseline, toCounts } from "../../../../scripts/guard-baseline.mjs";

describe("checkBaseline", () => {
  it("passes, with no warning, when every count equals its baseline", () => {
    const warn = vi.fn();
    const result = checkBaseline({ name: "T", counts: { a: 2, b: 1 }, baseline: { a: 2, b: 1 }, warn });
    expect(result).toEqual({ over: [], stale: [] });
    expect(warn).not.toHaveBeenCalled();
  });

  it("fails when a count grows past its baseline", () => {
    const warn = vi.fn();
    expect(() => checkBaseline({ name: "T", counts: { a: 3 }, baseline: { a: 2 }, fix: "Do it right", warn })).toThrow(
      /T: over the baseline\n {2}- a: 3 \(baseline 2\)\nDo it right/,
    );
  });

  it("fails on a new key with no baseline entry", () => {
    expect(() => checkBaseline({ name: "T", counts: new Map([["new.ts", 1]]), baseline: {}, warn: () => {} })).toThrow(
      /new\.ts: 1 \(not in the baseline\)/,
    );
  });

  it("reads a Windows path as the baseline's path", () => {
    const warn = vi.fn();
    checkBaseline({ name: "T", counts: ["apps\\web\\src\\a.ts: X"], baseline: { "apps/web/src/a.ts: X": 1 }, warn });
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns, and does not fail, when a count shrinks or a key goes away", () => {
    const warn = vi.fn();
    const result = checkBaseline({ name: "T", counts: { a: 1 }, baseline: { a: 3, gone: 2 }, warn });
    expect(result.over).toEqual([]);
    expect(result.stale).toEqual([
      { key: "a", count: 1, baseline: 3 },
      { key: "gone", count: 0, baseline: 2 },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("lower the entry for a to 1");
    expect(warn.mock.calls[0][0]).toContain("delete the entry for gone");
  });

  it("fails on growth and still warns on a shrink in the same call", () => {
    const warn = vi.fn();
    expect(() => checkBaseline({ name: "T", counts: { a: 5 }, baseline: { a: 1, b: 1 }, warn })).toThrow(/a: 5/);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("builds the fix text from the over entries when given a function", () => {
    expect(() =>
      checkBaseline({ name: "T", counts: ["x"], baseline: [], fix: (over) => over.map((o) => `fix ${o.key}`).join(","), warn: () => {} }),
    ).toThrow(/fix x/);
  });
});

describe("toCounts and compareBaseline", () => {
  it("reads Maps, objects, arrays and Sets", () => {
    expect([...toCounts(new Map([["a", 2]]))]).toEqual([["a", 2]]);
    expect([...toCounts({ a: 2, b: 0, c: "a reason" })]).toEqual([["a", 2], ["c", 1]]);
    expect([...toCounts(["a", "b"])]).toEqual([["a", 1], ["b", 1]]);
    expect([...toCounts(new Set(["a"]))]).toEqual([["a", 1]]);
  });

  it("treats a list baseline as one allowed hit per file", () => {
    expect(compareBaseline(new Set(["a", "c"]), ["a", "b"])).toEqual({
      over: [{ key: "c", count: 1, baseline: 0 }],
      stale: [{ key: "b", count: 0, baseline: 1 }],
    });
  });
});
