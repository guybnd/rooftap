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
// - The springs (Hearth section 8.2) are the phone's own, as CSS transitions:
//   a duration and a `linear()` easing each (`--pop-spring*`, `--pop-press-*`).
import {
  POP_BLOBS,
  POP_PAGES,
  POP_HOLD,
  POP_PRESS,
  POP_SPRING,
  POP_STACK,
  VAPOR,
  VAPOR_OPPOSITE,
  vaporName,
  popBlobIndex,
  popMarker,
  popMarkerSvg,
  popLabelStrokeSvg,
  popCalm,
  popDeepShade,
  popPage,
  popTile,
  popTints,
  popDropCssVars,
  popToneCssVars,
  softDropCssVars,
  springCss,
  type PopPage,
  type PopSpring,
  type SectionHue,
} from "@homeup/core";

const DAY = '[data-theme="pop-day"]';
const NIGHT = '[data-theme="pop-night"]';
const day = (sel: string) => sel.replaceAll("&", DAY);
const night = (sel: string) => sel.replaceAll("&", NIGHT);

/** The boxes Pop draws as cards. Keep in step with globals.css. */
export const POP_CARD = ':is([data-slot="list-group"],[data-slot="card"],[class~="bg-card"][class~="rounded-3xl"],[class~="bg-card"][class~="rounded-2xl"])';

function pageVars(page: PopPage): string {
  const t = popTints(page);
  return [
    `--pop-page:${page.page}`,
    `--pop-opp:${page.night ? VAPOR[VAPOR_OPPOSITE[vaporName(page.page)]] : page.accent}`,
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
  // Labels: one solid organic stroke (audit pick "tags" D); the four slots
  // stay so the per-position tilts keep a little variety.
  [0, 1, 2, 3].forEach((i) => vars.push(`--pop-mk-l${i}:${svgUrl(popLabelStrokeSvg())}`));
  [5, 13, 21].forEach((seed, i) => vars.push(`--pop-mk-h${i}:${svgUrl(popMarkerSvg(popMarker(seed, 3, 60)))}`));
  const tab = popMarker(5, 3);
  tab.paths.forEach((d, i) => vars.push(`--pop-mk-t${i}:${svgUrl(popMarkerSvg({ viewBox: tab.viewBox, paths: [d] }))}`));
  return vars.join(";");
}

/** Pop's springs, each as `--<name>-ms` and `--<name>` (its easing). */
const POP_SPRINGS: ReadonlyArray<readonly [string, PopSpring]> = [
  ["--pop-spring", POP_SPRING],
  ["--pop-press-down", POP_PRESS.down],
  ["--pop-press-up", POP_PRESS.up],
  ["--pop-press-go", POP_PRESS.letGo],
  ["--pop-stack-step", POP_STACK.step],
  ["--pop-stack-land", POP_STACK.land],
];

/** The spring tokens, and the same tokens at rest for a device that asks for reduced motion. */
export function popSpringVars(): { moving: string; still: string } {
  const moving: string[] = [];
  const still: string[] = [];
  for (const [name, spring] of POP_SPRINGS) {
    const { ms, easing } = springCss(spring);
    moving.push(`${name}-ms:${ms}ms`, `${name}:${easing}`);
    still.push(`${name}-ms:0ms`);
  }
  return { moving: moving.join(";"), still: still.join(";") };
}

export function popCss(hues: readonly SectionHue[]): string {
  const rules: string[] = [];
  const both = `${DAY},${NIGHT}`;
  // The sticker drop sizes (core pop-sticker.ts), on :root so every theme's rules can read them.
  rules.push(`:root{${popDropCssVars()};${softDropCssVars()};${popToneCssVars(false)}}`);
  // The sticker tones (core POP_STICKER_TONES): a night rule never repeats a drop just to change its colour.
  rules.push(`${NIGHT}{${popToneCssVars(true)}}`);
  rules.push(`${both}{${popMarkerMasks()}}`);
  const springs = popSpringVars();
  rules.push(`${both}{${springs.moving}}`);
  // The hold's shake, from core: one lean each way, and how long one takes.
  rules.push(
    `${both}{--pop-hold-step-ms:${POP_HOLD.shakeStepMs}ms;--pop-hold-px:${POP_HOLD.shakePx}px;--pop-hold-lean:${POP_HOLD.shakeDeg}deg}`
  );
  rules.push(`@media (prefers-reduced-motion:reduce){${both}{${springs.still}}}`);
  rules.push(`${DAY}{${pageVars(POP_PAGES.coral)}}`);
  rules.push(`${NIGHT}{${pageVars(popPage("coral", true))}}`);
  const big = [`.pop-list:has(.hue-tile[data-hue])`, `:has(*+* .hue-tile[data-hue])`, `:has(*+* [data-slot="list-item"])`, `:has(li~li)`, `:has(input:not([type="checkbox"]))`];

  // Day: pale tiles, cards in the tile colour, lists white with a page-colour shadow.
  for (const hue of hues) {
    const tile = popTile(hue);
    const blob = POP_BLOBS[popBlobIndex(hue)];
    rules.push(`${day(`& [data-hue="${hue}"],&[data-hue="${hue}"]`)},${night(`& [data-hue="${hue}"],&[data-hue="${hue}"]`)}{--pop-blob:${blob}}`);
    rules.push(`${day(`& [data-hue="${hue}"],&[data-hue="${hue}"]`)}{--pop-tile:${tile.tile};--pop-glyph:${tile.glyph};--pop-st:${tile.sticker};--pop-st-open:${tile.stickerOpen}}`);
    rules.push(`${day(`&:has(.section-glow[data-hue="${hue}"])`)}{${pageVars(popPage(hue))}}`);
    // A card whose tiles are all this section's: its fill and shadow.
    rules.push(`${day(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"])`)}{--pop-card-fill:${tile.cardFill};--pop-card-shadow:${tile.cardShadow}}`);
  }
  // Mixed cards and lists come after, so they win: white, ink shadow.
  for (const hue of hues) {
    rules.push(`${day(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"]):has(.hue-tile:not([data-hue="${hue}"]))`)}{--pop-card-fill:#fff;--pop-card-shadow:#161616;--pop-dots:none}`);
  }
  for (const b of big) rules.push(`${day(`& ${POP_CARD}${b}`)}{--pop-card-fill:#fff;--pop-card-shadow:#161616;--pop-dots:none}`);

  // Night (Vapor): a small one-section card is a bright block with ink text,
  // an ink tile and a shadow in a deep shade of itself. Lists and mixed
  // cards are flat purple panels with white text.
  const block = (fill: string, shadow: string) =>
    [
      `--pop-card-fill:${fill}`,
      `--pop-card-shadow:${shadow}`,
      `--foreground:${VAPOR.ink}`,
      `--card-foreground:${VAPOR.ink}`,
      `--muted-foreground:${VAPOR.inkSoft}`,
      `--pop-tile-in:${VAPOR.ink}`,
      `--pop-glyph-in:${fill}`,
      `--pop-btn:${VAPOR.ink}`,
      `--pop-btn-rim:${VAPOR.ink}`,
      `--pop-btn-text:#fff`,
      `--pop-warn-text:${VAPOR.ink}`,
      `--pop-rule:${VAPOR.ink}`,
      `--pop-muted-in:rgb(26 11 58 / 0.14)`,
      `color:${VAPOR.ink}`,
    ].join(";");
  const panel = [
    `--pop-card-fill:${VAPOR.panel}`,
    // A night panel lies flat: a shadow is its own colour or ink (audit pick, Dec 5).
    `--pop-card-shadow:transparent`,
    `--foreground:${VAPOR.text}`,
    `--card-foreground:${VAPOR.text}`,
    `--muted-foreground:${VAPOR.sub}`,
    `--pop-tile-in:initial`,
    `--pop-glyph-in:initial`,
    `--pop-btn:${VAPOR.cyan}`,
    `--pop-btn-rim:${VAPOR.cyan}`,
    `--pop-btn-text:${VAPOR.ink}`,
    `--pop-warn-text:${VAPOR.lemon}`,
    `--pop-rule:${VAPOR.divider}`,
    `--pop-muted-in:${VAPOR.divider}`,
    `--pop-dots:none`,
    `color:${VAPOR.text}`,
  ].join(";");
  rules.push(`${night(`& ${POP_CARD}`)}{${panel}}`);
  for (const hue of hues) {
    const tile = popTile(hue, true);
    rules.push(`${night(`& [data-hue="${hue}"],&[data-hue="${hue}"]`)}{--pop-tile:${tile.tile};--pop-glyph:${tile.glyph};--pop-st:${tile.sticker};--pop-st-open:${tile.stickerOpen}}`);
    rules.push(`${night(`&:has(.section-glow[data-hue="${hue}"])`)}{${pageVars(popPage(hue, true))}}`);
    // Every block is 15% calmer but the screen's main card (.pop-main), which
    // keeps its full colour (audit pick "night blocks" D).
    const calm = popCalm(tile.cardFill);
    rules.push(`${night(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"])`)}{${block(calm, popDeepShade(calm, VAPOR.ink))}}`);
    rules.push(`${night(`& ${POP_CARD}.pop-main:has(.hue-tile[data-hue="${hue}"])`)}{--pop-card-fill:${tile.cardFill};--pop-card-shadow:${tile.cardShadow}}`);
  }
  for (const hue of hues) {
    rules.push(`${night(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"]):has(.hue-tile:not([data-hue="${hue}"]))`)}{${panel}}`);
  }
  for (const b of big) rules.push(`${night(`& ${POP_CARD}${b}`)}{${panel}}`);
  return rules.join("");
}
