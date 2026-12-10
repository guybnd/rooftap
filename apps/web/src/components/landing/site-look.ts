
/**
 * The site's looks. One site, one set of markup: a look is only data (its
 * token block, its folder of app screens and its marks), looked up here.
 * Page code never checks which look is on; it asks this table (marks:
 * screen-marks.ts, so only the parts that ring marks load them).
 */
import { GRAPHITE_COLORS, POP_PAGES } from "@homeup/core";

export const SITE_LOOKS = ["pop", "graphite"] as const;
export type SiteLook = (typeof SITE_LOOKS)[number];

/** The look a first visit sees. */
export const DEFAULT_SITE_LOOK: SiteLook = "pop";

/** Where a visitor's pick is kept between visits. */
export const SITE_LOOK_KEY = "rooftap-site-look";

interface LookData {
  /** Its name in the look switch. */
  label: string;
  /** The icon the folded switch shows to go to this look: light or dark. */
  icon: "sun" | "moon";
  /** The swatch beside its name: a CSS background and the ring round it. */
  swatch: { background: string; ring: string };
  /** Where its app screens live, relative to the page. */
  screens: string;
  /** The demo's theme preference, for the live demo and the screen shoot. */
  demoTheme: string;
  /** Where the screen shoot writes its marks, beside this file. */
  marksFile: string;
}

export const SITE_LOOK_DATA: Record<SiteLook, LookData> = {
  pop: {
    label: "Pop",
    icon: "sun",
    swatch: { background: `conic-gradient(${POP_PAGES.coral.page} 0 25%, ${POP_PAGES.coral.accent} 0 50%, ${POP_PAGES.lilac.page} 0 75%, ${POP_PAGES.sun.page} 0)`, ring: "0 0 0 1.5px #161616" },
    screens: "landing/screens", demoTheme: "pop-day", marksFile: "screen-marks.json" },
  graphite: {
    label: "Graphite",
    icon: "moon",
    swatch: { background: "radial-gradient(circle at 35% 30%, #3a3a40, #0b0b0c 70%)", ring: `0 0 0 1px rgba(255,255,255,0.25), 0 0 6px color-mix(in srgb, ${GRAPHITE_COLORS.accent} 50%, transparent)` },
    screens: "landing/screens/graphite", demoTheme: "graphite", marksFile: "screen-marks-graphite.json" },
};

/** The look after this one, for the folded switch (one button that flips the look). */
export const nextSiteLook = (look: SiteLook): SiteLook => SITE_LOOKS[(SITE_LOOKS.indexOf(look) + 1) % SITE_LOOKS.length];

/** A stored pick, or null when it names no look. */
export const asSiteLook = (v: string | null | undefined): SiteLook | null => (SITE_LOOKS as readonly string[]).includes(v ?? "") ? (v as SiteLook) : null;

/** The live demo's address in a look: its theme follows the look the page wears. */
export const lookDemoHref = (href: string | null, look: SiteLook): string | null =>
  href && href.replace(/([?&]theme=)[^&#]*/, `$1${SITE_LOOK_DATA[look].demoTheme}`);
