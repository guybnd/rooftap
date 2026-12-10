import { POP_PAGES, popDropOffset, type NamedHue, type PopDrop } from "@homeup/core";
import { SITE_MARKER_VARS } from "./marker";
import type { SiteLook } from "./site-look";

/** Lengths in px, as one CSS value ("22px 26px"). */
const px = (...n: number[]) => n.map((v) => `${v}px`).join(" ");

/**
 * A hard drop from core POP_DROPS (or an explicit [right, down] pair), with an
 * optional spread. `spread` repeats the outline width so the drop sits under it.
 */
function drop(size: PopDrop, color: string, spread?: string): string {
  const o = popDropOffset(size);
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
    /** Cards, buttons and fields. */
    "--paper": "#fff",
    /** Text on an ink block. */
    "--on-ink": "#fff",
    "--site-font": 'var(--font-pop, "Archivo Black"), var(--font-heading), sans-serif',
    "--site-radius": `${px(22, 26, 20, 28)} / ${px(26, 20, 28, 22)}`,
    /** Outline widths: parts, small parts, the map board. */
    "--line": "2.5px",
    "--line-thin": "2px",
    "--line-thick": "3px",
    /** The map's string and its pins' drops. */
    "--pin": "#e3262f",
    "--pin-drop": "rgb(20 20 40 / 0.25)",
    "--pin-drop-strong": "rgb(20 20 40 / 0.35)",
    /** The wall behind the E-Ink frame. */
    "--wall": "#e4e5e8",
    /** Ink drops: buttons, controls, chips, crops, the lifted map note, icons. */
    "--drop-button": drop([3, 5], "var(--ink)", "3px"),
    "--drop-control": drop("m", "var(--ink)"),
    "--drop-chip": drop("s", "var(--ink)"),
    "--drop-crop": drop("l", "var(--ink)"),
    "--drop-lift": drop([4, 6], "var(--ink)"),
    "--drop-icon": drop("xl", "var(--ink)", "2.5px"),
    "--drop-icon-sm": drop("s", "var(--ink)", "2px"),
  },
  sections: popSections,
  perSection: {
    /** Drops in the section's page colour: device frames, phones, the map board, cards. */
    "--drop-frame": drop([8, 10], "var(--pc)"),
    "--drop-phone": drop([8, 10], "var(--pc)", "2.5px"),
    "--drop-board": drop("xxl", "var(--pc)"),
    "--drop-card": drop("xl", "var(--pc)"),
    "--drop-card-sm": drop("l", "var(--pc)"),
    "--drop-on": drop("m", "var(--pc)", "2.5px"),
  },
};

/** Every look's tokens. Graphite gets its own table in HOUP-799; until then it wears Pop. */
export const SITE_TOKENS: Record<SiteLook, SiteTokens> = { pop: POP, graphite: POP };

/** The title marks each look paints (marker.ts). */
const MARKERS: Record<SiteLook, Record<string, string>> = {
  pop: SITE_MARKER_VARS as Record<string, string>,
  graphite: SITE_MARKER_VARS as Record<string, string>,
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
export function siteLookCss(look: SiteLook): string {
  const t = SITE_TOKENS[look];
  const root = `[data-site-look="${look}"]`;
  const cycle = ["4n + 1", "4n + 2", "4n + 3", "4n"];
  return [
    `${root}{${decls({ ...t.root, ...MARKERS[look] })}${sectionDecls(t, "home")}}`,
    ...SITE_SECTIONS.slice(1).map((s) => `${root} > main > :nth-child(${cycle[SITE_SECTIONS.indexOf(s)]}){${sectionDecls(t, s)}}`),
    // A section, or a part of one such as the story stage, can name its colours.
    ...SITE_TINTS.map((tint) => `${root} main [data-tint="${tint}"]{${tintDecls(t, tint)}}`),
  ].join("\n");
}
