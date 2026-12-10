// The site's title marks are the app's label stroke (core POP_LABEL_STROKE,
// audit pick "tags" D), one stroke per line. Hand-drawn multi-band marks in
// the CSS stacked bands across the letters line to line (HOUP-786), so the
// CSS may not define its own marker pictures.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { POP_LABEL_STROKE } from "@homeup/core";
import { SITE_MARKER_VARS } from "./marker";
import { SITE_LOOKS } from "./site-look";
import { siteLookCss } from "./site-tokens";

describe("site title markers", () => {
  it("paint core's one-stroke label mark for every section", () => {
    const vars = SITE_MARKER_VARS as Record<string, string>;
    for (const name of ["home", "tasks", "groceries", "costs"]) {
      for (const key of [`--mark-${name}`, `--mark-${name}-hero`]) {
        const svg = decodeURIComponent(vars[key] ?? "");
        expect(svg, key).toContain(POP_LABEL_STROKE.path);
        expect(svg.match(/<path/g)?.length, key).toBe(1);
      }
    }
  });

  it("are not drawn by hand in the site CSS", () => {
    const css = readFileSync(join(__dirname, "landing.module.css"), "utf8");
    expect(css).not.toMatch(/--mark[\w-]*:\s*url\(/);
  });

  it("are set on every page root", () => {
    // Page roots are SitePage, which writes the look's block with the marks.
    for (const look of SITE_LOOKS) for (const name of ["home", "tasks", "groceries", "costs"]) expect(siteLookCss(look)).toContain(`--mark-${name}:url(`);
    // Any other root would get no tokens at all: no ink, paper or drops.
    const files = readdirSync(__dirname, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !f.endsWith("site-page.tsx") && !/\.test\.tsx?$/.test(f));
    for (const file of files) expect([file, /styles(\.page\b|\[["'`]page["'`]\])/.test(readFileSync(join(__dirname, file), "utf8"))]).toEqual([file, false]);
  });
});
