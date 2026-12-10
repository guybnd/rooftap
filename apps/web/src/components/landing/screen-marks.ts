import GRAPHITE_MARKS from "./screen-marks-graphite.json";
import POP_MARKS from "./screen-marks.json";
import type { MarkRect } from "./screens";
import type { SiteLook } from "./site-look";

/** The marks a story or crop rings, per scene then mark name (written by scripts/landing-screens.mjs). */
export type ScreenMarks = Readonly<Record<string, Readonly<Record<string, MarkRect>>>>;

const MARKS: Record<SiteLook, ScreenMarks> = {
  pop: POP_MARKS as unknown as ScreenMarks,
  graphite: GRAPHITE_MARKS as unknown as ScreenMarks,
};

/** The marks measured on one look's screens. */
export const marksFor = (look: SiteLook) => MARKS[look];
