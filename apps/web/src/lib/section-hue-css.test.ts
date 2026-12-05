import { describe, expect, it } from "vitest";
import { HUE_SETS, SECTION_HUE_IDS, SECTION_HUES, SKETCH_NIGHT_FILL, SKETCH_NIGHT_QUIET_FILL } from "@homeup/core";
import { sectionHueCss } from "./section-hue-css";

describe("sectionHueCss", () => {
  const css = sectionHueCss();

  it("declares every hue for both schemes", () => {
    for (const hue of SECTION_HUE_IDS) {
      expect(css).toContain(`[data-hue="${hue}"]{--hue-tile:${SECTION_HUES[hue].light.tile};`);
      expect(css).toContain(`.dark [data-hue="${hue}"]{--hue-tile:${SECTION_HUES[hue].dark.tile};`);
    }
  });

  it("sets the glow strength per scheme", () => {
    expect(css).toMatch(/:root\{--glow-opacity:0\.\d+\}/);
    expect(css).toMatch(/\.dark\{--glow-opacity:0\.\d+\}/);
  });

  it("gives Sorbet its own swatches and an aura under the glow", () => {
    expect(css).toContain(`[data-theme="sorbet-day"] [data-hue="mint"],[data-theme="sorbet-day"][data-hue="mint"]{--hue-tile:${HUE_SETS["sorbet-day"].mint.tile};`);
    expect(css).toMatch(/\[data-theme="sorbet-night"\] \.section-glow\{background:radial-gradient\(/);
  });

  it("gives Marker sketch cards their tile's block, ink when mixed, plum lists at night", () => {
    expect(css).toContain(`[data-theme^="marker"] :is([data-slot="list-group"],[data-slot="card"],[class~="bg-card"][class~="rounded-3xl"]):has(.hue-tile[data-hue="mint"]){--mk-block:${SECTION_HUES.mint.light.glow}}`);
    expect(css).toContain(`:has(.hue-tile[data-hue="mint"]):has(.hue-tile:not([data-hue="mint"])){--mk-block:var(--mk-ink)`);
    expect(css).toContain(`--mk-fill:${SKETCH_NIGHT_FILL.mint}`);
    expect(css).toContain(`:has(*+* .hue-tile[data-hue]){--mk-fill:${SKETCH_NIGHT_QUIET_FILL}}`);
    expect(css).toContain(`[data-theme^="marker"]:has(.section-glow[data-hue="mint"]){--mk-page-block:`);
  });
});

