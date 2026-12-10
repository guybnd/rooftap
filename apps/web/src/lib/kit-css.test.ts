import { describe, expect, it } from "vitest";
import { GRAPHITE_FILLS, THEME_IDS } from "@homeup/core";
import { kitCss } from "./kit-css";

describe("kitCss", () => {
  it("lights Graphite's cards and ground and letters it in Geist", () => {
    const css = kitCss(["graphite"]);
    expect(css).toContain(`[data-theme="graphite"] :is([data-slot="list-group"]`);
    expect(css).toContain(`{background-image:${GRAPHITE_FILLS.face}}`);
    expect(css).toContain(`[data-theme="graphite"] body,[data-theme="graphite"] [data-slot="head-ground"]{background-image:radial-gradient(520px 320px at 50% -60px, rgba(255,255,255,0.055), transparent 70%),${GRAPHITE_FILLS.ground};background-repeat:no-repeat;background-attachment:fixed}`);
    expect(css).toContain(`[data-theme="graphite"] [class~="font-mono"]{font-family:var(--font-sans);font-variant-numeric:tabular-nums}`);
  });

  it("lights Graphite's cards with the mock's edge light", () => {
    const css = kitCss(["graphite"]);
    expect(css).toContain(`[data-theme="graphite"] .edge-light{display:block;position:absolute;inset:0;border:0;z-index:-1;border-radius:inherit;overflow:hidden;pointer-events:none;background:radial-gradient(170px 127.5px at 34px 30px,color-mix(in srgb,var(--hue-glyph) 30%,transparent),transparent 72%)`);
    expect(css).toContain("left:16px;right:35%;top:0;height:1px;background:linear-gradient(90deg,transparent,var(--hue-glyph) 30%,transparent);opacity:0.9");
    expect(css).toContain("kit-edge-breathe 4200ms ease-in-out 1350ms infinite");
    expect(css).toContain(`[data-theme="graphite"] .hue-tile{box-shadow:0 0 0 1px color-mix(in srgb,var(--hue-glyph) 24%,transparent),0 6px 16px -6px color-mix(in srgb,var(--hue-glyph) 60%,transparent)}`);
  });

  it("writes only the hidden edge light for themes whose kit is flat", () => {
    const css = kitCss(THEME_IDS.filter((id) => id !== "graphite"));
    expect(css).not.toContain("[data-theme=");
    expect(css).toContain(".edge-light{display:none}");
  });

  it("fades the page out over 120 ms on a Graphite tab change and holds the new one for its rise", () => {
    const css = kitCss(["graphite"]);
    expect(css).toContain(`html[data-theme="graphite"][data-nav-transition^="shift-"]::view-transition-old(route-content){animation:kit-page-out 120ms cubic-bezier(0.16,1,0.3,1) both}`);
    expect(css).toContain(`html[data-theme="graphite"][data-nav-transition^="shift-"]::view-transition-new(route-content){animation:kit-page-hold 120ms linear both}`);
    expect(css).toContain(`html[data-theme="graphite"][data-nav-transition^="shift-"]::view-transition-group(route-content){animation-duration:120ms}`);
    expect(kitCss(THEME_IDS.filter((id) => id !== "graphite"))).not.toContain("kit-page-out");
  });
});
