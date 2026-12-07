// The Pop press on web (Hearth section 8.2). Web plays the phone's springs as
// CSS transitions, so the tokens must come from core, and a pressed sticker
// must sink straight: no rule may tilt it again or time it with another token.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POP_PRESS, POP_SPRING, springCss } from "@homeup/core";
import { popCss, popSpringVars } from "./pop-css";

const stops = (easing: string) => easing.replace(/^linear\(|\)$/g, "").split(",").map(Number);

describe("Pop spring tokens", () => {
  const { moving, still } = popSpringVars();

  it("carries each spring as a duration and a linear() easing", () => {
    for (const [name, spring] of [
      ["--pop-spring", POP_SPRING],
      ["--pop-press-down", POP_PRESS.down],
      ["--pop-press-up", POP_PRESS.up],
      ["--pop-press-go", POP_PRESS.letGo],
    ] as const) {
      const { ms, easing } = springCss(spring);
      expect(moving).toContain(`${name}-ms:${ms}ms`);
      expect(moving).toContain(`${name}:${easing}`);
      expect(easing).toMatch(/^linear\(0, .*, 1\)$/);
    }
  });

  it("sinks and lets go without a bounce, and springs back up past its rest", () => {
    expect(Math.max(...stops(springCss(POP_PRESS.down).easing))).toBeLessThanOrEqual(1);
    expect(Math.max(...stops(springCss(POP_PRESS.letGo).easing))).toBeLessThanOrEqual(1);
    expect(Math.max(...stops(springCss(POP_PRESS.up).easing))).toBeGreaterThan(1.1);
    // Sinking is quicker than coming back up, and a pulled sticker is quickest.
    expect(springCss(POP_PRESS.letGo).ms).toBeLessThan(springCss(POP_PRESS.down).ms);
    expect(springCss(POP_PRESS.down).ms).toBeLessThan(springCss(POP_PRESS.up).ms);
  });

  it("is instant under reduced motion", () => {
    const tokens = still.split(";");
    // Every spring is still, the press ones among them (more springs join this list as moves are built).
    expect(tokens.every((token) => /^--pop-[a-z-]+-ms:0ms$/.test(token))).toBe(true);
    expect(tokens).toEqual(
      expect.arrayContaining(["--pop-press-down-ms:0ms", "--pop-press-go-ms:0ms", "--pop-press-up-ms:0ms", "--pop-spring-ms:0ms"])
    );
    const css = popCss([]);
    expect(css).toContain(`[data-theme="pop-day"],[data-theme="pop-night"]{${moving}}`);
    expect(css).toContain(`@media (prefers-reduced-motion:reduce){[data-theme="pop-day"],[data-theme="pop-night"]{${still}}}`);
  });
});

describe("Pop press rules in globals.css", () => {
  const css = fs.readFileSync(path.join(__dirname, "../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
  const pressed = rules.filter((r) => /\[data-theme[\^]?="pop-/.test(r.selector) && /:active/.test(r.selector) && /transform|translate/.test(r.body));

  it("finds the press rules", () => {
    // Sticker buttons, .pop-press, the two cards, the roof button, row stickers and the flat segment.
    expect(pressed.length).toBeGreaterThanOrEqual(6);
  });

  it("never tilts or scales a pressed sticker", () => {
    for (const r of pressed) expect(r.body, r.selector).not.toMatch(/rotate|scale/);
  });

  it("sinks a sticker onto its drop on the press springs", () => {
    for (const r of pressed.filter((r) => /box-shadow:\s*0 0 0 0/.test(r.body))) {
      expect(r.body, r.selector).toContain("var(--pop-press-down-ms)");
      expect(r.body, r.selector).toContain("var(--pop-press-down)");
    }
    // Every one of them comes back up on the up spring.
    const sinking = pressed.filter((r) => /box-shadow:\s*0 0 0 0/.test(r.body)).length;
    const rising = rules.filter((r) => /\[data-theme\^="pop-"\]/.test(r.selector) && /var\(--pop-press-up-ms\) var\(--pop-press-up\)/.test(r.body)).length;
    expect(sinking).toBeGreaterThanOrEqual(5);
    expect(rising).toBeGreaterThanOrEqual(5);
  });

  it("keeps the drop's colour while it shrinks, so the shadow never flashes", () => {
    for (const r of pressed) {
      const flat = r.body.match(/box-shadow:\s*0 0 0 0 ([^;!]+)/);
      if (flat) expect(flat[1].trim(), r.selector).toMatch(/^var\(--/);
    }
  });
});
