import type { CSSProperties } from "react";
import { POP_PAGES, popLabelStrokeSvg, popTints, type NamedHue } from "@homeup/core";

/**
 * The site's title marks: the app's label stroke (core POP_LABEL_STROKE,
 * audit pick "tags" D): one thick organic stroke behind each line of a
 * title, no bands, so a stroke never crosses the letters of the line above
 * or below. The colours are the app's own Pop tints for each page the site
 * scrolls through, so the site and the app paint the same mark.
 */
const SECTIONS: ReadonlyArray<readonly [string, NamedHue]> = [
  ["home", "coral"],
  ["tasks", "lilac"],
  ["groceries", "mint"],
  ["costs", "sun"],
];

const svgUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** `--mark-<section>` (pale, section titles) and `--mark-<section>-hero` (the accent, the hero title). Spread on each page root. */
export const SITE_MARKER_VARS = Object.fromEntries(
  SECTIONS.flatMap(([name, hue]) => {
    const tints = popTints(POP_PAGES[hue]);
    return [
      [`--mark-${name}`, svgUrl(popLabelStrokeSvg(tints.markLabel))],
      [`--mark-${name}-hero`, svgUrl(popLabelStrokeSvg(tints.markHero))],
    ];
  })
) as CSSProperties;
