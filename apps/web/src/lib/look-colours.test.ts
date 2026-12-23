// A new look is one table of colours (core pop-look.ts), a kit row and a token
// block (.docs/design/new-theme.md). These rules keep it that way (HOUP-779):
// - globals.css: a `[data-look]` rule reads roles (`--look-*`, `--pop-*`) and
//   holds no colour of its own, and only a theme's token block names it;
// - code: no screen or shared part names a Pop theme, or writes a colour by
//   hand. What is left (map pins, a barcode's paper)
//   is counted below, and the counts only shrink (scripts/guard-baseline.mjs).
// The probes (look-probe.test.ts, and the phone's look-probe.screen.test.tsx)
// check the same thing from the other side, with loud colours in the table.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POP_LOOKS, popLookCssVars } from "@homeup/core";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";

const repo = path.resolve(__dirname, "../../../..");
/** Comments blanked at the same length, so line numbers hold. */
const css = fs.readFileSync(path.join(repo, "apps/web/src/app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
const rules = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({
  selector: m[1].trim(),
  body: m[2],
  at: `globals.css:${css.slice(0, m.index! + m[0].indexOf(m[1].trim())).split("\n").length}`,
}));

/** Black is a shade, not a colour of the look: an inner shadow, a mask, a darker mix. */
const BLACK = /#000(?:000)?\b|rgba?\(\s*0[\s,]+0[\s,]+0\b[^)]*\)/gi;
const COLOUR = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(?:rgba?|hsla?|oklch)\(\s*[\d.]/gi;
const colours = (text: string) => text.replace(BLACK, "").match(COLOUR) ?? [];

describe("globals.css under a look", () => {
  it("finds the look's rules", () => {
    expect(rules.filter((r) => r.selector.includes("[data-look")).length).toBeGreaterThan(150);
  });

  it("holds no colour of its own", () => {
    const found = rules.filter((r) => r.selector.includes("[data-look") && colours(r.body).length > 0).map((r) => `${r.at} ${r.selector.slice(0, 80)}`);
    expect(found, "read a role: var(--look-...), listed in core pop-look.ts").toEqual([]);
  });

  it("names a Pop theme only on its token block", () => {
    const found = rules.filter((r) => /data-theme\^?="pop-/.test(r.selector) && !/^\[data-theme="pop-(day|night)"\]$/.test(r.selector));
    expect(found.map((r) => `${r.at} ${r.selector.slice(0, 80)}`), 'use [data-look], or [data-look="dark"] when the parts themselves differ').toEqual([]);
  });

  it("reads only roles its look has", () => {
    const names = (look: Parameters<typeof popLookCssVars>[0]) => new Set(popLookCssVars(look).split(";").map((v) => v.slice(0, v.indexOf(":"))));
    const day = names(POP_LOOKS.day);
    const night = names(POP_LOOKS.night);
    const found: string[] = [];
    for (const r of rules) {
      const has = r.selector.includes('[data-look="dark"]') ? night : r.selector.includes('[data-look="light"]') ? day : new Set([...day].filter((n) => night.has(n)));
      for (const [name] of r.body.matchAll(/--look-[a-z-]+/g)) if (!has.has(name)) found.push(`${r.at} ${name}`);
    }
    expect(found).toEqual([]);
  });
});

const ROOTS = ["packages/ui/src", "apps/mobile/src", "apps/web/src"];
// The site has its own look, the server draws no theme, and pop-css.ts builds the variables these rules ask for.
const SKIP = /\/(?:landing|api|test|node_modules)\/|\.test\.|\/lib\/mcp\/|\.d\.ts$/;

function sources(): { file: string; code: string }[] {
  const out: { file: string; code: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const file = path.relative(repo, full).split(path.sep).join("/");
      if (SKIP.test(entry.isDirectory() ? `/${file}/` : `/${file}`)) continue;
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name)) out.push({ file, code: fs.readFileSync(full, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1") });
    }
  };
  for (const root of ROOTS) walk(path.join(repo, root));
  return out;
}

// Only shrinks. Each line says what its colour is.
const COLOUR_BASELINE: Record<string, number> = {
  "apps/mobile/src/components/animated-icon.tsx": 1, // the launch screen
  "apps/mobile/src/features/appointments/appointment-row.tsx": 1, // an agent with no colour
  "apps/mobile/src/features/home/sky.tsx": 2, // the weather chart's lines
  "apps/mobile/src/widgets/PopWidget.tsx": 1, // transparent
  "apps/web/src/app/layout.tsx": 2, // the browser bar before the app starts
  "apps/web/src/app/recipes/recipe-photo.tsx": 1, // a photo's paper
  "apps/web/src/components/apartment-detail-map.tsx": 1, // map pins
  "apps/web/src/components/card-code.tsx": 1, // a barcode's paper
  "apps/web/src/components/itinerary-map.tsx": 4, // map pins and routes
  "apps/web/src/components/map-view.tsx": 10, // map pins
  "apps/web/src/components/ui/pulse-tile.tsx": 2, // the Home chip's bar (core HOME_CHIP is the mock's own palette)
  "apps/web/src/lib/assistant/photos.ts": 1, // a photo's paper
  "apps/web/src/lib/recipe-photo-server.ts": 1, // a photo's paper
  "packages/ui/src/components/card-code.tsx": 1, // a barcode's paper
  "packages/ui/src/components/kit-ground.tsx": 2, // white light on a night ground
  "packages/ui/src/components/list-item.tsx": 1, // the Marker sketch's divider at night
  "packages/ui/src/components/scratch-off.tsx": 2, // the line through a done row in a plain theme
  "packages/ui/src/components/segmented-control.tsx": 2, // the Marker sketch's picked tab
  "packages/ui/src/components/swipe-actions.tsx": 1, // a check for white, not a colour
  "packages/ui/src/theme/theme-vars.ts": 2, // the Marker sketch's highlighter
};

describe("screens and shared parts", () => {
  it("never write a colour by hand", () => {
    const counts = Object.fromEntries(sources().map(({ file, code }) => [file, colours(code).length]).filter(([, n]) => n));
    checkBaseline({ name: "look-colours COLOUR_BASELINE", counts, baseline: COLOUR_BASELINE, fix: "Read the look's role (usePopLook on web, useThemeMaterial().look or usePopPage().tints on the phone), or a theme token" });
  });

  it("never name a Pop theme", () => {
    const found = sources().filter(({ code }) => /["'`]pop-(?:day|night)["'`]/.test(code)).map((s) => s.file);
    expect(found, "ask the theme's kit (core themeKit) or its look").toEqual([]);
  });
});
