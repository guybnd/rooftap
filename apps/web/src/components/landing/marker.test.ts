// The site's title marks are the app's label stroke (core POP_LABEL_STROKE,
// audit pick "tags" D), one stroke per line. Hand-drawn multi-band marks in
// the CSS stacked bands across the letters line to line (HOUP-786), so the
// CSS may not define its own marker pictures.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { POP_LABEL_STROKE } from "@homeup/core";
import { SITE_MARKER_VARS } from "./marker";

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
    for (const file of readdirSync(__dirname).filter((f) => f.endsWith(".tsx"))) {
      const src = readFileSync(join(__dirname, file), "utf8");
      for (const tag of src.match(/<div className=\{styles\.page\}[^>]*>/g) ?? []) {
        expect(tag, file).toContain("style={SITE_MARKER_VARS}");
      }
    }
  });
});
