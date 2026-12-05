// Pop (Hearth section 10.5): the per-hue and per-page colours the
// `[data-theme="pop-day"]` block in globals.css reads, worked out once in
// core (pop-theme.ts) so the phone paints the same values. The root layout
// inlines this with the section hue CSS.
//
// - Each `[data-hue]` gets its tile, glyph, card and sticker colours and its
//   blob shape (`--pop-*`).
// - A card holding tiles of one section takes that section's card colours; a
//   card that mixes sections, or holds a list, is white with a page-colour
//   shadow.
// - The page (read off the mounted `.section-glow`) sets the page colour,
//   accent, ground and button tints.
// - The marker strokes are SVG masks painted in the accent, a few seeded
//   shapes picked per element by position.
import {
  POP_BLOBS,
  POP_PAGES,
  POP_THEME_IDS,
  popBlobIndex,
  popMarker,
  popMarkerSvg,
  popPage,
  popTile,
  popTints,
  type PopPage,
  type SectionHue,
} from "@homeup/core";

const POP = POP_THEME_IDS.map((t) => `[data-theme="${t}"]`);
const each = (sel: string) => POP.map((p) => sel.replaceAll("&", p)).join(",");

/** The boxes Pop draws as cards. Keep in step with globals.css. */
export const POP_CARD = ':is([data-slot="list-group"],[data-slot="card"],[class~="bg-card"][class~="rounded-3xl"],[class~="bg-card"][class~="rounded-2xl"])';

function pageVars(page: PopPage): string {
  const t = popTints(page);
  return [
    `--pop-page:${page.page}`,
    `--pop-accent:${page.accent}`,
    `--pop-bg:${t.ground}`,
    `--pop-btn:${t.buttonFill}`,
    `--pop-btn-rim:${t.buttonFill}`,
    `--pop-kw:${t.keywordMark}`,
    `--pop-field:${t.fieldFill}`,
    `--pop-bar:${t.barFill}`,
    `--pop-mk-hero:${t.markHero}`,
    `--pop-mk-label:${t.markLabel}`,
    `--pop-mk-tab:${t.markTab}`,
    `--background:${t.ground}`,
  ].join(";");
}

const svgUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** Mask shapes: four label strokes (two lines, tight), three hero strokes, and the tab's three lines one per mask for the pen-in. */
export function popMarkerMasks(): string {
  const vars: string[] = [];
  [3, 11, 19, 27].forEach((seed, i) => vars.push(`--pop-mk-l${i}:${svgUrl(popMarkerSvg(popMarker(seed, 2, 40, true)))}`));
  [5, 13, 21].forEach((seed, i) => vars.push(`--pop-mk-h${i}:${svgUrl(popMarkerSvg(popMarker(seed, 3, 60)))}`));
  const tab = popMarker(5, 3);
  tab.paths.forEach((d, i) => vars.push(`--pop-mk-t${i}:${svgUrl(popMarkerSvg({ viewBox: tab.viewBox, paths: [d] }))}`));
  return vars.join(";");
}

export function popCss(hues: readonly SectionHue[]): string {
  const rules: string[] = [];
  rules.push(`${each("&")}{${pageVars(POP_PAGES.coral)};${popMarkerMasks()}}`);
  for (const hue of hues) {
    const tile = popTile(hue);
    const blob = POP_BLOBS[popBlobIndex(hue)];
    rules.push(
      `${each(`& [data-hue="${hue}"],&[data-hue="${hue}"]`)}{--pop-tile:${tile.tile};--pop-glyph:${tile.glyph};--pop-st:${tile.sticker};--pop-st-open:${tile.stickerOpen};--pop-blob:${blob}}`
    );
    rules.push(`${each(`&:has(.section-glow[data-hue="${hue}"])`)}{${pageVars(popPage(hue))}}`);
    // A card whose tiles are all this section's: its fill and shadow.
    rules.push(`${each(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"])`)}{--pop-card-fill:${tile.cardFill};--pop-card-shadow:${tile.cardShadow}}`);
  }
  // Mixed cards and lists come after, so they win: white, page-colour shadow.
  for (const hue of hues) {
    rules.push(`${each(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"]):has(.hue-tile:not([data-hue="${hue}"]))`)}{--pop-card-fill:#fff;--pop-card-shadow:var(--pop-page);--pop-dots:none}`);
  }
  const big = [`:has(*+* .hue-tile[data-hue])`, `:has(*+* [data-slot="list-item"])`, `:has(li~li)`, `:has(input:not([type="checkbox"]))`];
  for (const b of big) rules.push(`${each(`& ${POP_CARD}${b}`)}{--pop-card-fill:#fff;--pop-card-shadow:var(--pop-page);--pop-dots:none}`);
  return rules.join("");
}
