// Pop (Hearth section 10.5): the colours the `[data-look]` rules in
// globals.css read, worked out once in core (pop-look.ts, pop-theme.ts) so the
// phone paints the same values. The root layout inlines this with the section
// hue CSS. A rule in globals.css never holds a colour of its own: it reads a
// role (`--look-*`), a named fill (`--pop-event-*`) or a page colour (`--pop-*`).
//
// - Every theme whose kit has a look gets that look's roles (`--look-*`).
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
  POP_EVENT_FILL,
  POP_GOOD_FILL,
  POP_HOLD,
  POP_PRESS,
  POP_RAIN_HOUR,
  POP_SPRING,
  POP_STACK,
  POP_STATUS,
  ROOFTAP_TILE,
  THEME_IDS,
  popBlobIndex,
  popBlockOpposite,
  popMarker,
  popMarkerSvg,
  popLabelStrokeSvg,
  popCalm,
  popDeepShade,
  popLookCssVars,
  popPage,
  popPick,
  popTile,
  popTints,
  popDropCssVars,
  stickerTabCssVars,
  popToneCssVars,
  softDropCssVars,
  springCss,
  themeKit,
  type PopDarkLook,
  type PopLightLook,
  type PopLook,
  type PopPage,
  type PopSpring,
  type SectionHue,
  type ThemeId,
} from "@homeup/core";

/** Every theme with a look, and the scope its own values go on. */
const LOOKS = THEME_IDS.flatMap((id) => {
  const { look } = themeKit(id);
  return look ? [{ id, look }] : [];
});
/** Any theme with a look: components/theme-provider.tsx and the boot script put the look's scheme on <html>. */
const ANY = "[data-look]";
const scope = (id: ThemeId) => (sel: string) => sel.replaceAll("&", `[data-theme="${id}"]`);

/** The boxes Pop draws as cards. Keep in step with globals.css. */
export const POP_CARD = ':is([data-slot="list-group"],[data-slot="card"],[class~="bg-card"][class~="rounded-3xl"],[class~="bg-card"][class~="rounded-2xl"])';

function pageVars(page: PopPage): string {
  const t = popTints(page);
  return [
    `--pop-page:${page.page}`,
    `--pop-opp:${page.look.blocks ? popBlockOpposite(page.page, page.look) : page.accent}`,
    `--pop-accent:${page.accent}`,
    `--pop-picked:${t.picked}`,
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

/** The named fills that are one list for every look, and the few that pick a side of a pair. */
const NAMED_FILLS = [
  ...Object.entries(POP_EVENT_FILL).map(([kind, fill]) => `--pop-event-${kind}:${fill}`),
  ...Object.entries(POP_STATUS).map(([status, fill]) => `--pop-status-${status}:${fill}`),
  `--pop-good:${POP_GOOD_FILL}`,
  `--rooftap-tile:${ROOFTAP_TILE}`,
].join(";");

export function popCss(hues: readonly SectionHue[]): string {
  const rules: string[] = [];
  // The sticker drop sizes (core pop-sticker.ts) and the named fills, on :root so every theme's rules can read them.
  rules.push(`:root{${popDropCssVars()};${stickerTabCssVars()};${softDropCssVars()};${popToneCssVars()};${NAMED_FILLS}}`);
  // Each look's roles and sticker tones: a rule never repeats a drop, a fill or a letter colour just to change it at night.
  for (const { id, look } of LOOKS) {
    rules.push(`[data-theme="${id}"]{${popLookCssVars(look)};${popToneCssVars(look)};--pop-rain:${popPick(look, POP_RAIN_HOUR)}}`);
  }
  rules.push(`${ANY}{${popMarkerMasks()}}`);
  const springs = popSpringVars();
  rules.push(`${ANY}{${springs.moving}}`);
  // The hold's shake, from core: one lean each way, and how long one takes.
  rules.push(
    `${ANY}{--pop-hold-step-ms:${POP_HOLD.shakeStepMs}ms;--pop-hold-px:${POP_HOLD.shakePx}px;--pop-hold-lean:${POP_HOLD.shakeDeg}deg}`
  );
  rules.push(`@media (prefers-reduced-motion:reduce){${ANY}{${springs.still}}}`);
  for (const hue of hues) rules.push(`${ANY} [data-hue="${hue}"],${ANY}[data-hue="${hue}"]{--pop-blob:${POP_BLOBS[popBlobIndex(hue)]}}`);
  for (const { id, look } of LOOKS) rules.push(...(look.dark ? darkRules(scope(id), look, hues) : lightRules(scope(id), look, hues)));
  return rules.join("");
}

type Scope = (sel: string) => string;

/** A list, or a card with more than one row or a field in it. */
const BIG = [`.pop-list:has(.hue-tile[data-hue])`, `:has(*+* .hue-tile[data-hue])`, `:has(*+* [data-slot="list-item"])`, `:has(li~li)`, `:has(input:not([type="checkbox"]))`];

/** What every look paints per page and per hue: the page's colours, and each hue's tile and top bar sticker. */
function hueRules(at: Scope, look: PopLook, hue: SectionHue): string[] {
  const tile = popTile(hue, look);
  return [
    `${at(`& [data-hue="${hue}"],&[data-hue="${hue}"]`)}{--pop-tile:${tile.tile};--pop-glyph:${tile.glyph};--pop-st:${tile.sticker};--pop-st-open:${tile.stickerOpen}}`,
    `${at(`&:has(.section-glow[data-hue="${hue}"])`)}{${pageVars(popPage(hue, look))}}`,
  ];
}

/** A light look: pale tiles, cards in the tile colour, lists white with a page-colour shadow. */
function lightRules(at: Scope, look: PopLightLook, hues: readonly SectionHue[]): string[] {
  // A recess in a card is a light wash of the card's own shadow, or of the
  // page on a white card (its shadow is ink there, and Pop has no grey).
  const recess = (colour: string) => `--pop-muted-in:color-mix(in oklab,${colour} 16%,${look.panel})`;
  const link = `--pop-link-text:${look.link}`;
  const rules = [`${at("&")}{${pageVars(popPage("coral", look))};${link}}`, `${at(`& ${POP_CARD}`)}{${recess("var(--pop-page)")};${link}}`];
  for (const hue of hues) {
    const tile = popTile(hue, look);
    rules.push(...hueRules(at, look, hue));
    // A card whose tiles are all this section's: its fill and shadow.
    rules.push(`${at(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"])`)}{--pop-card-fill:${tile.cardFill};--pop-card-shadow:${tile.cardShadow};${recess(tile.cardShadow)};--pop-link-text:${look.linkOnTile}}`);
  }
  // Mixed cards and lists come after, so they win: white, ink shadow.
  const plain = `{--pop-card-fill:${look.panel};--pop-card-shadow:${look.ink};${recess("var(--pop-page)")};${link};--pop-dots:none}`;
  for (const hue of hues) {
    rules.push(`${at(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"]):has(.hue-tile:not([data-hue="${hue}"]))`)}${plain}`);
  }
  for (const b of BIG) rules.push(`${at(`& ${POP_CARD}${b}`)}${plain}`);
  return rules;
}

/**
 * A dark look: a small one-section card is a bright block with ink text, an
 * ink tile and a shadow in a deep shade of itself. Lists and mixed cards are
 * flat panels with light text.
 */
function darkRules(at: Scope, look: PopDarkLook, hues: readonly SectionHue[]): string[] {
  const rules = [`${at("&")}{${pageVars(popPage("coral", look))}}`];
  const button = look.blocks[look.fixed.button];
  const block = (fill: string, shadow: string) =>
    [
      `--pop-card-fill:${fill}`,
      `--pop-card-shadow:${shadow}`,
      `--foreground:${look.ink}`,
      `--card-foreground:${look.ink}`,
      `--muted-foreground:${look.inkSoft}`,
      `--pop-tile-in:${look.ink}`,
      `--pop-glyph-in:${fill}`,
      `--pop-btn:${look.ink}`,
      `--pop-btn-rim:${look.ink}`,
      `--pop-btn-text:${look.onBlock}`,
      `--pop-link-text:${look.ink}`,
      `--pop-kw-in:${look.ink}`,
      `--pop-danger-text:${look.ink}`,
      `--pop-warn-text:${look.ink}`,
      `--pop-ok-text:${look.ink}`,
      `--pop-rule:${look.ink}`,
      `--pop-muted-in:color-mix(in srgb,${look.ink} 10%,transparent)`,
      `color:${look.ink}`,
    ].join(";");
  const panel = [
    `--pop-card-fill:${look.panel}`,
    // A night panel lies flat: a shadow is its own colour or ink (audit pick, Dec 5).
    `--pop-card-shadow:transparent`,
    `--foreground:${look.text}`,
    `--card-foreground:${look.text}`,
    `--muted-foreground:${look.textSoft}`,
    `--pop-tile-in:initial`,
    `--pop-glyph-in:initial`,
    `--pop-btn:${button}`,
    `--pop-btn-rim:${button}`,
    `--pop-btn-text:${look.ink}`,
    `--pop-link-text:${button}`,
    `--pop-kw-in:initial`,
    `--pop-danger-text:initial`,
    `--pop-warn-text:${look.warnText}`,
    `--pop-ok-text:initial`,
    `--pop-rule:${look.rule}`,
    `--pop-muted-in:${look.rule}`,
    `--pop-dots:none`,
    `color:${look.text}`,
  ].join(";");
  rules.push(`${at(`& ${POP_CARD}`)}{${panel}}`);
  // A piece with a fill of its own (a comment line) can stand on a bright block or a filled row. Its words sit on
  // that fill, so they keep the look's own colours, and the block does not show through (phone twin: PopOffBlock).
  rules.push(
    `${at("& [data-own-fill]")}{${[
      `--foreground:${look.text}`,
      `--muted-foreground:${look.textSoft}`,
      `--pop-muted-in:${look.rule}`,
      `--pop-kw-in:initial`,
      `--own-fill-under:${look.panel}`,
      `color:${look.text}`,
    ].join(";")}}`,
  );
  for (const hue of hues) {
    const tile = popTile(hue, look);
    rules.push(...hueRules(at, look, hue));
    // Every block is 15% calmer but the screen's main card (.pop-main), which
    // keeps its full colour (audit pick "night blocks" D). Both are the whole
    // block, letters too: a main card can hold a list, and then the panel
    // rules below would turn its letters white on the bright fill.
    const calm = popCalm(tile.cardFill);
    rules.push(`${at(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"])`)}{${block(calm, popDeepShade(calm, look.ink))}}`);
    rules.push(`${at(`& ${POP_CARD}.pop-main:has(.hue-tile[data-hue="${hue}"])`)}{${block(tile.cardFill, tile.cardShadow)}}`);
  }
  for (const hue of hues) {
    rules.push(`${at(`& ${POP_CARD}:has(.hue-tile[data-hue="${hue}"]):has(.hue-tile:not([data-hue="${hue}"]))`)}{${panel}}`);
  }
  for (const b of BIG) rules.push(`${at(`& ${POP_CARD}${b}`)}{${panel}}`);
  return rules;
}
