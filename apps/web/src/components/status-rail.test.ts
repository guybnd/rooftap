// The Refreshing chip hid behind a page's own sticky bar: both were sticky at
// the top of the same scroller, and the bar had the same layer or a higher one
// (HOUP-322). Every status chip floats in StatusRail, and no page's sticky bar
// may reach its layer.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(__dirname, "..");
const files = (fs.readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
const read = (f: string) => fs.readFileSync(path.join(SRC, f), "utf8");

/** Every z layer named in a class string that also says `sticky`. */
function stickyLayers(source: string): number[] {
  return [...source.matchAll(/(["'`])((?:(?!\1)[^\n])*)\1/g)]
    .map((m) => m[2])
    .filter((classes) => /(^|[\s:])sticky(\s|$)/.test(classes))
    .flatMap((classes) => [...classes.matchAll(/(?:^|[\s:])z-\[?(\d+)\]?/g)].map((z) => Number(z[1])));
}

describe("the status rail", () => {
  const rail = Math.max(...stickyLayers(read("components/status-rail.tsx")));

  it("paints over every sticky bar on a page", () => {
    const found = files.filter((f) => f !== "components/status-rail.tsx").flatMap((f) => stickyLayers(read(f)).map((z) => ({ f, z })));
    expect(found.length).toBeGreaterThan(5);
    expect(found.filter(({ z }) => z >= rail)).toEqual([]);
  });

  it("holds every status chip", () => {
    for (const f of ["components/revalidating-indicator.tsx", "components/offline-indicator.tsx"]) {
      expect(read(f), f).toContain("<StatusRail");
      expect(stickyLayers(read(f)), f).toEqual([]);
      // Over a page's bar now, so a chip that took clicks would block the buttons under it.
      expect(read(f), f).not.toContain("pointer-events-auto");
    }
  });
});
