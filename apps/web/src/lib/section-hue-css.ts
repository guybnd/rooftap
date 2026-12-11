// Hearth v2: the section identity hues (packages/core section-hues.ts) as CSS
// custom properties. The root layout inlines this once, so `data-hue` on any
// element resolves `--hue-tile` / `--hue-glyph` / `--hue-glow` for the
// active scheme (`.dark` on <html> picks the night swatch, the e-paper
// theme one grey, Sorbet its own set) with no second
// copy of the values to keep in step, and no flash before hydration.
import { switchCss } from "./switch-css";
import { pickerCss } from "./picker-css";
import {
  GLOW_AURA,
  HUE_SET_IDS,
  INK_HUE_SWATCH,
  SECTION_GLOW_OPACITY,
  SECTION_HUE_IDS,
  customSectionHues,
  hueSwatch,
  STILL_THEME_IDS,
  THEME_IDS,
  themeKit,
  SKETCH_NIGHT_QUIET_FILL,
  sketchNightFill,
  type GlowAuraLayer,
  type SectionHueSwatch,
} from "@homeup/core";
import { kitCss } from "./kit-css";
import { popCss } from "./pop-css";

function declarations(swatch: SectionHueSwatch): string {
  return `--hue-tile:${swatch.tile};--hue-glyph:${swatch.glyph};--hue-glow:${swatch.glow}`;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

function auraLayer(layer: GlowAuraLayer): string {
  return `radial-gradient(ellipse ${pct(layer.rx)} ${pct(layer.ry)} at ${pct(layer.cx)} ${pct(layer.cy)},${layer.color} 0%,transparent ${pct(layer.fade)})`;
}

// The section's own wash (globals.css .section-glow), phone and wide shapes.
const WASH = "radial-gradient(ellipse 85% 78% at var(--glow-x) -8%,var(--glow-hue) 0%,color-mix(in srgb,var(--glow-hue) 35%,transparent) 55%,transparent 100%)";
const WASH_WIDE = "radial-gradient(ellipse 55% 85% at var(--glow-x) -10%,var(--glow-hue) 0%,color-mix(in srgb,var(--glow-hue) 35%,transparent) 55%,transparent 100%)";

// Marker sketch (globals.css `[data-theme^="marker"]`): the boxes that wear a
// colour block. Keep in step with the card selector there.
const SKETCH_CARD = ':is([data-slot="list-group"],[data-slot="card"],[class~="bg-card"][class~="rounded-3xl"])';

/**
 * Marker sketch's card colours (Hearth section 10.4). A card's offset block
 * (--mk-block) is the glow of the section its rows' tiles wear; a card whose
 * tiles mix sections gets plain ink; one with no tile falls back to the
 * page's section (--mk-page-block, read off the mounted glow). At night a
 * one-section card is filled deep in its hue (--mk-fill) while a big list
 * (two tiled rows or more) or a mixed card stays quiet plum.
 */
function sketchRules(hues: readonly string[]): string[] {
  const rules: string[] = [];
  const night = '[data-theme="marker-night"]';
  const any = '[data-theme^="marker"]';
  for (const hue of hues) {
    const glow = hueSwatch(hue as Parameters<typeof hueSwatch>[0], "light").glow;
    const nightGlow = hueSwatch(hue as Parameters<typeof hueSwatch>[0], "dark").glow;
    const fill = sketchNightFill(hue as Parameters<typeof sketchNightFill>[0]);
    const tile = `.hue-tile[data-hue="${hue}"]`;
    rules.push(`${any}:has(.section-glow[data-hue="${hue}"]){--mk-page-block:${glow}}`);
    rules.push(`${night}:has(.section-glow[data-hue="${hue}"]){--mk-page-block:${nightGlow}}`);
    rules.push(`${any} ${SKETCH_CARD}:has(${tile}){--mk-block:${glow}}`);
    rules.push(`${night} ${SKETCH_CARD}:has(${tile}){--mk-block:${nightGlow};--mk-fill:${fill}}`);
    // Tiles stay the bright day sticker at night (dark tiles read as muddy browns).
    rules.push(`${night} ${tile}{${declarations(hueSwatch(hue as Parameters<typeof hueSwatch>[0], "light"))}}`);
  }
  // Mixed and big cards come after, so they win over the one-hue rules.
  for (const hue of hues) {
    const tile = `.hue-tile[data-hue="${hue}"]`;
    rules.push(`${any} ${SKETCH_CARD}:has(${tile}):has(.hue-tile:not([data-hue="${hue}"])){--mk-block:var(--mk-ink);--mk-fill:${SKETCH_NIGHT_QUIET_FILL}}`);
  }
  // A list: a tile, or a row, inside something that comes after a sibling,
  // at any depth (CSS can't count tiles across rows, and :has can't nest).
  const big = [`:has(*+* .hue-tile[data-hue])`, `:has(.hue-tile[data-hue]):has(*+* [data-slot="list-item"])`];
  for (const b of big) rules.push(`${night} ${SKETCH_CARD}${b}{--mk-fill:${SKETCH_NIGHT_QUIET_FILL}}`);
  return rules;
}

export function sectionHueCss(): string {
  const rules = [`:root{--glow-opacity:${SECTION_GLOW_OPACITY.light}}`, `.dark{--glow-opacity:${SECTION_GLOW_OPACITY.dark}}`];
  // The curated hues, then any colour a module manifest picks.
  const hues = [...SECTION_HUE_IDS, ...customSectionHues()];
  for (const hue of hues) {
    rules.push(`[data-hue="${hue}"]{${declarations(hueSwatch(hue, "light"))}}`);
    rules.push(`.dark [data-hue="${hue}"]{${declarations(hueSwatch(hue, "dark"))}}`);
  }
  // The e-paper theme: every section wears the one grey tile and no glow.
  for (const theme of STILL_THEME_IDS) {
    rules.push(`[data-theme="${theme}"]{--glow-opacity:${SECTION_GLOW_OPACITY.ink}}`);
    rules.push(`[data-theme="${theme}"] [data-hue],[data-theme="${theme}"][data-hue]{${declarations(INK_HUE_SWATCH)}}`);
  }
  // Themes with their own hue set (Sorbet): their swatches, glow strength and
  // the fixed aura painted under the section's wash.
  for (const theme of HUE_SET_IDS) {
    rules.push(`[data-theme="${theme}"]{--glow-opacity:${SECTION_GLOW_OPACITY[theme]}}`);
    for (const hue of hues) {
      rules.push(`[data-theme="${theme}"] [data-hue="${hue}"],[data-theme="${theme}"][data-hue="${hue}"]{${declarations(hueSwatch(hue, theme))}}`);
    }
    const aura = GLOW_AURA[theme];
    if (aura?.length) {
      const layers = aura.map(auraLayer).join(",");
      rules.push(`[data-theme="${theme}"] .section-glow{background:${WASH},${layers}}`);
      rules.push(`@media (min-width:768px){[data-theme="${theme}"] .section-glow{background:${WASH_WIDE},${layers}}}`);
    }
  }
  // The theme kit (core theme-kit.ts): a theme whose section colour is not
  // the page glow (Graphite's edge light) hides the wash.
  for (const theme of THEME_IDS) {
    if (themeKit(theme).glow === "edge") rules.push(`[data-theme="${theme}"] .section-glow{display:none}`);
  }
  rules.push(...sketchRules(hues));
  rules.push(popCss(hues));
  // The kit's raised faces, lit ground and type, after Pop's so they win where both name a card.
  rules.push(kitCss());
  // The Switch under each kit (HOUP-695).
  rules.push(switchCss());
  // The time and date pickers under each kit (HOUP-726).
  rules.push(pickerCss());
  return rules.join("");
}
