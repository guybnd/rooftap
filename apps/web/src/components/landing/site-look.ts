
/**
 * The site's looks. One site, one set of markup: a look is only data (its
 * token block, its folder of app screens and its marks), looked up here.
 * Page code never checks which look is on; it asks this table (marks:
 * screen-marks.ts, so only the parts that ring marks load them).
 */
export const SITE_LOOKS = ["pop", "graphite"] as const;
export type SiteLook = (typeof SITE_LOOKS)[number];

/** The look a first visit sees. */
export const DEFAULT_SITE_LOOK: SiteLook = "pop";

interface LookData {
  /** Where its app screens live, relative to the page. */
  screens: string;
  /** The demo's theme preference, for the live demo and the screen shoot. */
  demoTheme: string;
  /** Where the screen shoot writes its marks, beside this file. */
  marksFile: string;
}

export const SITE_LOOK_DATA: Record<SiteLook, LookData> = {
  pop: { screens: "landing/screens", demoTheme: "pop-day", marksFile: "screen-marks.json" },
  graphite: { screens: "landing/screens/graphite", demoTheme: "graphite", marksFile: "screen-marks-graphite.json" },
};
