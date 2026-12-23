import { GRAPHITE_COLORS, GRAPHITE_FILLS, GRAPHITE_HUES, GRAPHITE_RADIUS, GRAPHITE_SHADOWS, GRAPHITE_SITE_SHADOWS, GRAPHITE_TILE_ALPHA, POP_PAGES, popDropOffset, type NamedHue, type PopDrop } from "@homeup/core";
import { SITE_MARKER_VARS } from "./marker";
import type { SiteLook } from "./site-look";

/** Lengths in px, as one CSS value ("22px 26px"). */
const px = (...n: number[]) => n.map((v) => `${v}px`).join(" ");

/**
 * A hard drop from core POP_DROPS (or an explicit [right, down] pair), with an
 * optional spread. `spread` repeats the outline width so the drop sits under it.
 */
function drop(size: PopDrop | readonly [number, number], color: string, spread?: string): string {
  const o = typeof size === "string" ? popDropOffset(size) : size;
  if (!o) return "none";
  return `${px(o[0], o[1])} 0${spread ? ` ${spread}` : ""} ${color}`;
}

/**
 * The site's look tokens. One site, one stylesheet (landing.module.css): it
 * draws every part with these variables and never names a colour, a drop or
 * a title font itself. Each look is one token table here, written out as one
 * CSS block by siteLookCss(). A new look is a new table, never new markup or
 * per-look CSS (site-look-guard.test.ts fails on either).
 */

/** The page colours the sections take in turn down the page, and their order. */
export const SITE_SECTIONS = ["home", "tasks", "groceries", "costs"] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number];

/** The app page each site section wears (core POP_PAGES). */
const SECTION_HUE: Record<SiteSection, NamedHue> = { home: "coral", tasks: "lilac", groceries: "mint", costs: "sun" };

/** A section's colour pair, after the app's Pop pages: page colour, accent, ground tint, button. */
export interface SectionColors {
  pc: string;
  ac: string;
  gc: string;
  bc: string;
}

export interface SiteTokens {
  /** Set once on the page root. */
  root: Record<`--${string}`, string>;
  /** Each section's colours. */
  sections: Record<SiteSection, SectionColors>;
  /**
   * Set again wherever a section sets its colours, because these read the
   * section's colours (a variable that reads another resolves where it is set).
   */
  perSection: Record<`--${string}`, string>;
  /**
   * The glyph colour on warm-hue tiles (coral, sun, peach, olive), or null to
   * keep each hue's own glyph. Pop sets ink: deep warm shades read brown.
   */
  warmGlyph: string | null;
}

const popSections = Object.fromEntries(
  SITE_SECTIONS.map((s) => {
    const p = POP_PAGES[SECTION_HUE[s]];
    return [s, { pc: p.page, ac: p.accent, gc: p.ground, bc: p.button }];
  })
) as Record<SiteSection, SectionColors>;

/** Pop (the app's day theme, Dec 5 2026): white ground, ink outlines, hard offset drops, Archivo Black titles. */
const POP: SiteTokens = {
  root: {
    "--ink": "#161616",
    "--ink-2": "#2c2c36",
    /** Quiet labels: facts, hints, tabs not picked. */
    "--ink-3": "#2c2c36",
    "--nav-ink": "var(--ink)",
    "--option-ink": "var(--ink)",
    /** The chosen option's text (Phone or Desktop). */
    "--pick-ink": "var(--ink)",
    /** Rules and borders the base styles draw (the theme's --border). */
    "--border-ink": "var(--ink)",
    /** The blur of the glow round a spot a feature points at. */
    "--pin-blur": "24px",
    "--head-ink": "var(--ink-2)",
    /** The page ground, and the solid fill of cards, buttons and fields. */
    "--ground": "#fff",
    "--paper": "#fff",
    /** A picture layered over a part's fill (none: the fill shows). */
    "--face": "none",
    /** The phone screen and the device switch's well. */
    "--screen": "var(--paper)",
    "--well": "var(--paper)",
    /** Ink blocks: code and the footer, and text on them. */
    "--deep": "var(--ink)",
    "--on-ink": "#fff",
    "--on-accent": "var(--ink)",
    "--phone-body": "var(--ink)",
    "--site-font": 'var(--font-pop, "Archivo Black"), var(--font-heading), sans-serif',
    "--title-weight": "400",
    "--title-tracking": "-0.025em",
    "--title-leading": "1.08",
    "--title-leading-hero": "1.02",
    "--body-weight": "500",
    "--label-weight": "700",
    "--strong-weight": "800",
    "--facts-weight": "600",
    "--button-weight": "800",
    "--note-weight": "800",
    "--head-weight": "700",
    "--button-h": "50px",
    "--button-ring": "3px",
    "--site-radius": `${px(22, 26, 20, 28)} / ${px(26, 20, 28, 22)}`,
    "--board-radius": "20px",
    "--note-radius": "3px",
    "--tile-radius": "58% 42% 55% 45% / 48% 60% 40% 52%",
    /** Outline widths, and the outlines a part draws (border shorthand). */
    "--line": "2.5px",
    "--line-thin": "2px",
    "--line-thick": "3px",
    "--outline": "var(--line) solid var(--ink)",
    "--outline-thin": "var(--line-thin) solid var(--ink)",
    "--outline-thick": "var(--line-thick) solid var(--ink)",
    "--frame-line": "var(--line) solid var(--ink)",
    /** The rule under the top bar and over the footer. */
    "--rule": "var(--line) solid var(--ink)",
    "--link-thick": "2.5px",
    "--mark-pad": "0 0.14em",
    "--section-edge": "transparent",
    "--nav-bg": "var(--paper)",
    "--nav-blur": "none",
    "--code-ring": "none",
    "--wall": "#e4e5e8",
    /** The map's string, its pins and its notes. */
    "--pin": "#e3262f",
    "--pin-drop": "rgb(20 20 40 / 0.25)",
    "--pin-drop-strong": "rgb(20 20 40 / 0.35)",
    "--pin-show": "block",
    "--string": "var(--pin)",
    "--string-w": "2",
    "--string-opacity": "0.55",
    "--string-shadow": `drop-shadow(${drop([1, 2], "var(--pin-drop)")})`,
    "--string-on-w": "3.4",
    "--tilt-k": "1",
    "--chosen-l": "0.84",
    "--chosen-c": "0.15",
    "--note-glow": "0px",
    /** Section tiles: how much of the glyph colour and of the paper mix into the tile's hue. */
    "--tile-glyph": "0%",
    "--tile-dark": "0%",
    "--tile-ring": "0px",
    "--icon-tilt": "-6deg",
    "--doodles": "1",
    "--pointer-glow": "none",
    /** Ink drops: buttons, controls, chips, crops, the lifted map note, icons. */
    "--drop-button": drop([3, 5], "var(--ink)", "3px"),
    "--drop-button-alt": drop([3, 5], "var(--ink)", "3px"),
    "--drop-control": drop("m", "var(--ink)"),
    "--drop-well": drop("m", "var(--ink)"),
    "--drop-chip": drop("s", "var(--ink)"),
    "--drop-crop": drop("l", "var(--ink)"),
    "--drop-lift": drop([4, 6], "var(--ink)"),
    "--drop-pick": "0 0 0 2px var(--ink)",
    "--drop-icon": `0 0 0 var(--line) var(--ink), ${drop("xl", "var(--ink)", "2.5px")}`,
    "--drop-icon-sm": `0 0 0 var(--line-thin) var(--ink), ${drop("s", "var(--ink)", "2px")}`,
  },
  sections: popSections,
  warmGlyph: "var(--ink)",
  perSection: {
    "--accent-fill": "var(--ac)",
    "--pick-bg": "var(--ac)",
    "--section-bg": "color-mix(in oklab, var(--gc) 9%, var(--paper))",
    "--board-bg": "radial-gradient(circle, color-mix(in oklab, var(--gc) 45%, var(--paper)) 1.4px, transparent 1.6px) 0 0 / 16px 16px, color-mix(in oklab, var(--gc) 26%, var(--paper))",
    "--head-bg": "oklch(from var(--pc) 0.9 0.09 h)",
    /** A card's light (none in Pop). */
    "--edge": "none",
    "--mark-ink": "currentColor",
    "--mark-glow": "none",
    "--link-rule": "var(--pc)",
    "--idx-ink": "var(--ink)",
    "--pointer": "var(--ink)",
    /** How much of the section colour the line from a feature to its spot takes. */
    "--pointer-pc": "0%",
    "--grid": "var(--ink)",
    "--string-on": "var(--pin)",
    "--string-on-shadow": `drop-shadow(${drop([1, 2], "var(--pin-drop)")})`,
    "--ring-spot": "0 0 0 3px var(--ink), 0 0 0 6px var(--ac)",
    /** Drops in the section's page colour: device frames, phones, the map board, cards. */
    "--drop-frame": drop([8, 10], "var(--pc)"),
    "--drop-eink": drop([8, 10], "var(--pc)"),
    "--drop-phone": `0 0 0 var(--line) var(--ink), ${drop([8, 10], "var(--pc)", "2.5px")}`,
    "--drop-board": drop("xxl", "var(--pc)"),
    "--drop-card": drop("xl", "var(--pc)"),
    "--drop-card-sm": drop("l", "var(--pc)"),
    "--drop-on": `0 0 0 var(--line) var(--ink), ${drop("m", "var(--pc)", "2.5px")}`,
  },
};

const G = GRAPHITE_COLORS;
const REST = GRAPHITE_SHADOWS.rest;
const LIFT = GRAPHITE_SHADOWS.lift;
/** A frame's glow in the section colour (mock option A). */
const GLOW = GRAPHITE_SITE_SHADOWS.frameGlow("var(--pc)");
const graphiteSection = (pc: string): SectionColors => ({ pc, ac: G.accent, gc: pc, bc: pc });

/**
 * Graphite, the night look (Guy's pick A, "edge light", Dec 10 2026): raised
 * matte cards on a near-black ground, each lit along its top-left edge in
 * the section's hue, Geist titles, coral buttons. Values from core
 * graphite-theme.ts and the pick page mock.
 */
const GRAPHITE: SiteTokens = {
  root: {
    ...POP.root,
    "--ink": G.text,
    "--ink-2": G.text2,
    "--ink-3": G.text3,
    "--nav-ink": G.text2,
    "--option-ink": G.text3,
    "--pick-ink": G.text,
    "--border-ink": G.edge,
    "--pin-blur": "26px",
    "--head-ink": G.text3,
    "--ground": G.ground,
    "--paper": G.surface,
    "--face": GRAPHITE_FILLS.face,
    "--screen": G.ground,
    "--well": G.groundTop,
    "--deep": "#050506",
    "--on-ink": G.text,
    "--on-accent": G.onAccent,
    "--phone-body": "#000",
    "--site-font": "var(--font-sans), sans-serif",
    "--title-weight": "600",
    "--title-tracking": "-0.045em",
    "--title-leading": "1.02",
    "--title-leading-hero": "1.02",
    "--body-weight": "400",
    "--label-weight": "500",
    "--strong-weight": "600",
    "--facts-weight": "400",
    "--button-weight": "600",
    "--note-weight": "500",
    "--head-weight": "600",
    "--button-h": "48px",
    "--button-ring": "0px",
    "--site-radius": `${GRAPHITE_RADIUS.card}px`,
    "--board-radius": `${GRAPHITE_RADIUS.card}px`,
    "--note-radius": "12px",
    "--tile-radius": "9px",
    "--outline": "0 solid transparent",
    "--outline-thin": "0 solid transparent",
    "--outline-thick": "0 solid transparent",
    "--frame-line": "1px solid rgba(255,255,255,0.12)",
    "--rule": `1px solid ${G.hairline}`,
    "--link-thick": "1px",
    "--mark-pad": "0",
    "--section-edge": G.hairline,
    "--nav-bg": "rgba(8,8,10,0.78)",
    "--nav-blur": "blur(14px)",
    "--code-ring": GRAPHITE_SITE_SHADOWS.codeRing,
    "--wall": G.surfaceTop,
    "--pin-show": "none",
    "--string": "rgba(255,255,255,0.22)",
    "--string-w": "1.5",
    "--string-opacity": "1",
    "--string-shadow": "none",
    "--string-on-w": "2.4",
    "--tilt-k": "0",
    "--chosen-l": "0.34",
    "--chosen-c": "0.06",
    "--note-glow": "24px",
    "--tile-glyph": `${GRAPHITE_TILE_ALPHA * 100}%`,
    "--tile-dark": "100%",
    "--tile-ring": "1px",
    "--icon-tilt": "0deg",
    "--doodles": "0",
    "--drop-button": GRAPHITE_SITE_SHADOWS.button(G.accent),
    "--drop-button-alt": REST,
    "--drop-control": REST,
    "--drop-well": GRAPHITE_SITE_SHADOWS.well,
    "--drop-chip": REST,
    "--drop-crop": REST,
    "--drop-lift": REST,
    "--drop-pick": REST,
    "--drop-icon": GRAPHITE_SITE_SHADOWS.icon(G.accent),
    "--drop-icon-sm": GRAPHITE_SITE_SHADOWS.icon(G.accent),
  },
  warmGlyph: null,
  sections: { home: graphiteSection(G.accent), tasks: graphiteSection(GRAPHITE_HUES.task), groceries: graphiteSection(GRAPHITE_HUES.groceries), costs: graphiteSection(GRAPHITE_HUES.costs) },
  perSection: {
    "--accent-fill": G.accent,
    "--pick-bg": GRAPHITE_FILLS.face,
    "--section-bg": `radial-gradient(620px 360px at 50% -60px, rgba(255,255,255,0.055), transparent 70%), radial-gradient(900px 420px at 18% 0, color-mix(in srgb, var(--pc) 7%, transparent), transparent 70%), ${GRAPHITE_FILLS.ground}`,
    "--board-bg": `radial-gradient(circle, rgba(255,255,255,0.06) 1px, transparent 1.3px) 0 0 / 18px 18px, var(--edge), ${GRAPHITE_FILLS.face}`,
    "--head-bg": G.surfaceTop,
    /** Edge light: the section's hue in the card's top-left corner (GRAPHITE_GLOW, mock 170 x 127 at 34, 30). */
    "--edge": "radial-gradient(170px 127px at 34px 30px, color-mix(in srgb, var(--pc) 22%, transparent), transparent 72%)",
    "--mark-ink": "var(--pc)",
    "--mark-glow": GRAPHITE_SITE_SHADOWS.markGlow("var(--pc)"),
    "--link-rule": "rgba(255,255,255,0.35)",
    "--idx-ink": "var(--pc)",
    "--pointer": "var(--pc)",
    "--pointer-pc": "100%",
    "--grid": G.hairline,
    "--string-on": "var(--pc)",
    "--string-on-shadow": GRAPHITE_SITE_SHADOWS.stringGlow("var(--pc)"),
    "--ring-spot": GRAPHITE_SITE_SHADOWS.ringSpot("var(--pc)"),
    "--drop-frame": `${LIFT}, ${GLOW}`,
    "--drop-eink": LIFT,
    "--drop-phone": `${GRAPHITE_SITE_SHADOWS.phoneRim}, ${LIFT}, ${GLOW}`,
    "--drop-board": REST,
    "--drop-card": REST,
    "--drop-card-sm": REST,
    "--drop-on": REST,
  },
};

/** Every look's tokens. */
export const SITE_TOKENS: Record<SiteLook, SiteTokens> = { pop: POP, graphite: GRAPHITE };

/** The title marks each look paints (marker.ts). Graphite paints none: its titles' marked words take the section hue. */
const MARKERS: Record<SiteLook, Record<string, string>> = {
  pop: SITE_MARKER_VARS as Record<string, string>,
  graphite: Object.fromEntries(Object.keys(SITE_MARKER_VARS).map((k) => [k, "none"])),
};

const decls = (vars: Record<string, string>) =>
  Object.entries(vars)
    .map(([k, v]) => `${k}:${v};`)
    .join("");

/** Colours, marks and section drops for one set of section colours. */
const colourDecls = (t: SiteTokens, c: SectionColors, marks: SiteSection) =>
  decls({ "--pc": c.pc, "--ac": c.ac, "--gc": c.gc, "--bc": c.bc, "--mark": `var(--mark-${marks})`, "--mark-hero": `var(--mark-${marks}-hero)`, ...t.perSection });
const sectionDecls = (t: SiteTokens, s: SiteSection) => colourDecls(t, t.sections[s], s);

/**
 * The names a part can give in data-tint: each section, and coral (home's
 * colours on a ground of its own page colour, for a use case).
 */
export const SITE_TINTS = [...SITE_SECTIONS, "coral"] as const;
export type SiteTint = (typeof SITE_TINTS)[number];
const tintDecls = (t: SiteTokens, tint: SiteTint) =>
  tint === "coral" ? colourDecls(t, { ...t.sections.home, gc: t.sections.home.pc }, "home") : sectionDecls(t, tint);

/**
 * The CSS for one look, on the page root that carries data-site-look. The
 * sections take the page colours in turn down the page (home, tasks,
 * groceries, costs); a section with data-tint names its own, so taking a
 * section out does not shift the ones after it.
 */
/** Hues whose deep shades read brown. */
const WARM_HUES = ["coral", "sun", "peach", "olive"] as const;

export function siteLookCss(look: SiteLook): string {
  const t = SITE_TOKENS[look];
  const root = `[data-site-look="${look}"]`;
  const cycle = ["4n + 1", "4n + 2", "4n + 3", "4n"];
  return [
    `${root}{${decls({ ...t.root, ...MARKERS[look] })}${sectionDecls(t, "home")}}`,
    ...SITE_SECTIONS.slice(1).map((s) => `${root} > main > :nth-child(${cycle[SITE_SECTIONS.indexOf(s)]}){${sectionDecls(t, s)}}`),
    // A section, or a part of one such as the story stage, can name its colours.
    ...SITE_TINTS.map((tint) => `${root} main [data-tint="${tint}"]{${tintDecls(t, tint)}}`),
    // No brown: a look may draw glyphs on warm tiles in one colour.
    ...(t.warmGlyph ? [`${root} :is(${WARM_HUES.map((h) => `[data-hue="${h}"]`).join(", ")}){--hue-glyph:${t.warmGlyph};}`] : []),
  ].join("\n");
}
