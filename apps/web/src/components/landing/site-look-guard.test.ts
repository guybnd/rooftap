// One site, many looks (Guy, Dec 10: "I don't want to have to maintain 3
// websites"). A look is only data: its token table in site-tokens.ts, its
// screens and its marks (site-look.ts). The stylesheet draws every part with
// the tokens and never names a colour; page code never asks which look is
// on. This test fails on a colour in the stylesheet outside the device art
// below, on CSS written for one look, and on page code that checks the look.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE_LOOKS } from "./site-look";
import { SITE_SECTIONS, SITE_TOKENS, siteLookCss } from "./site-tokens";

const css = readFileSync(join(__dirname, "landing.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * Rules that may name colours: drawings of real things (a phone body, a
 * camera, a receipt, a browser frame, the E-Ink frame) that look the same in
 * every look, and older parts still to move onto tokens. Only shrinks.
 */
const LITERAL_OK = new Set([
  ".phone",
  ".phoneScreen",
  ".finger",
  ".rail",
  ".launcher",
  ".lock",
  ".dockApp i",
  ".push",
  ".camera",
  ".paper",
  ".paperLine",
  ".viewfinder",
  ".shutter",
  ".browser",
  ".browserBar",
  ".browserBar > span",
  ".einkFrame",
  ".einkMat",
  // Older parts, to move onto tokens:
  ".navMenuList",
  ".chatAvatar",
  ".mapGrid",
]);

const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|color)\(|\boklch\(\s*[\d.]|(?<![\w-])(?:white|black|red|green|blue|gr[ae]y|silver|yellow|orange|purple|pink|brown|navy|teal|maroon|olive|lime|aqua|fuchsia)(?![\w-])/gi;

describe("site looks are tokens, not forks", () => {
  it("the stylesheet names no colour outside device art", () => {
    const found: string[] = [];
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = sel.trim().replace(/\s+/g, " ");
      // Quoted text (a font name such as "Archivo Black") is not a colour.
      const hits = body.replace(/"[^"]*"|'[^']*'/g, "").match(COLOUR);
      if (hits && !LITERAL_OK.has(selector)) found.push(`${selector}: ${hits.join(" ")}`);
    }
    expect(found).toEqual([]);
  });

  it("the stylesheet has no rules for one look", () => {
    expect(css).not.toMatch(/data-site-look|\bgraphite\b/i);
  });

  // The CSS build (lightningcss) keeps only the -webkit- line when both are
  // written, and Chromium reads only the plain one: the top bar lost its blur.
  // Write the plain property; the build adds the prefix.
  it("writes backdrop-filter plain, never with its -webkit- twin", () => {
    expect(css.match(/-webkit-backdrop-filter[^;]*;/g) ?? []).toEqual([]);
  });

  it("page code never checks which look is on", () => {
    const allowed = /^(site-look|site-look-context|site-tokens|screen-marks)\.ts$|\.test\.tsx?$/;
    const checks = /["'`](graphite|pop)["'`](?!\s+in\b)|look\s*[!=]==|[!=]==\s*look\b|DEFAULT_SITE_LOOK|SITE_LOOKS\s*(\[|\.indexOf)|SITE_TOKENS|SITE_LOOK_DATA\[\s*["'`]|look\.(startsWith|includes)\(|case\s+["'`]/;
    const files = (dir: string) =>
      readdirSync(dir, { recursive: true })
        .map(String)
        .filter((f) => /\.tsx?$/.test(f) && !f.split("/").includes("dist") && !f.split("/").includes("node_modules") && !allowed.test(f.split("/").pop()!))
        .map((f) => join(dir, f));
    const landingStatic = join(__dirname, "../../../landing-static");
    const offenders = [...files(__dirname), ...files(landingStatic)].filter((f) => checks.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("every look fills the same tokens", () => {
    const keys = (look: (typeof SITE_LOOKS)[number]) => {
      const t = SITE_TOKENS[look];
      return [Object.keys(t.root).sort(), Object.keys(t.perSection).sort(), SITE_SECTIONS.map((s) => Object.keys(t.sections[s]).sort())];
    };
    for (const look of SITE_LOOKS) expect([look, keys(look)]).toEqual([look, keys("pop")]);
  });

  it("each look's block sets every token the stylesheet reads", () => {
    // Every variable the stylesheet reads with no fallback is set in the
    // stylesheet itself, by the app theme (globals.css), or by each look's block.
    // Also set elsewhere: the app theme (globals.css), the section hues
    // (lib/section-hue-css.ts), inline styles in the landing parts, and the
    // fonts next/font names.
    const sources = [join(__dirname, "../../app/globals.css"), join(__dirname, "../../lib/section-hue-css.ts"), ...readdirSync(__dirname).filter((f) => f.endsWith(".tsx")).map((f) => join(__dirname, f))].map((f) => readFileSync(f, "utf8"));
    const setElsewhere = new Set<string>(["--font-sans", ...[css, ...sources].flatMap((t) => [...t.matchAll(/(--[\w-]+)["'`]?(?:\s+as\s+string)?\s*[:\]]/g)].map((m) => m[1]))]);
    const read = new Set([...css.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((m) => m[1]));
    for (const look of SITE_LOOKS) {
      const set = new Set([...siteLookCss(look).matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
      expect([look, [...read].filter((v) => !set.has(v) && !setElsewhere.has(v))]).toEqual([look, []]);
    }
  });
});
