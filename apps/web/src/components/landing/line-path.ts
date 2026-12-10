import type { Rect as PxRect } from "./scenes/streams";

/**
 * A line from a feature to its spot on the phone. Side by side (desktop), it
 * leaves the right edge of the feature list (one x for every line) and
 * curves into the spot's facing edge, on its middle line. Stacked
 * (phone, the screens above the caption), it leaves the feature's corner,
 * runs up the margin beside the phone and turns into the spot's side, so it
 * never crosses the screen.
 *
 * `avoid` is the first phone when the spot sits on the second one. The line
 * then runs under the first phone and up the gap between the two, so it
 * never crosses the first phone's screen.
 */
export function linePath(from: PxRect, to: PxRect, within: PxRect, startX?: number, avoid?: PxRect): string {
  const fromCx = from.x + from.w / 2;
  const fromCy = from.y + from.h / 2;
  const toCx = to.x + to.w / 2;
  const toCy = to.y + to.h / 2;
  if (Math.abs(toCx - fromCx) > Math.abs(toCy - fromCy) * 1.2) {
    const dir = toCx > fromCx ? 1 : -1;
    // Every line of a caption leaves from one x, the right edge of its list.
    const x1 = dir > 0 ? (startX ?? from.x + from.w) + 4 : from.x - 4;
    const x2 = dir > 0 ? to.x - 3 : to.x + to.w + 3;
    if (dir > 0 && avoid && x1 < avoid.x && to.x >= avoid.x + avoid.w) return aroundPath(x1, fromCy, x2, toCy, avoid);
    const cx = (x1 + x2) / 2;
    return `M${x1} ${fromCy} C${cx} ${fromCy} ${cx} ${toCy} ${x2} ${toCy}`;
  }
  // Up the left margin into the spot's left side, or up the right margin when the spot sits right of centre.
  const right = toCx > within.w / 2;
  const x0 = right ? from.x + from.w - 10 : from.x + 10;
  const y1 = from.y - 2;
  const x2 = right ? to.x + to.w + 3 : to.x - 3;
  const r = Math.min(14, Math.abs(x2 - x0), Math.abs(y1 - toCy));
  const sx = right ? -1 : 1;
  return `M${x0} ${y1} L${x0} ${toCy + r} Q${x0} ${toCy} ${x0 + sx * r} ${toCy} L${x2} ${toCy}`;
}

/** Gap kept between the line and the phone it runs around, in px. */
const AROUND_GAP = 16;

/**
 * From (x1, y1) down under `avoid`, along its bottom, up the gap on its
 * right and into (x2, y2).
 */
function aroundPath(x1: number, y1: number, x2: number, y2: number, avoid: PxRect): string {
  const below = avoid.y + avoid.h + AROUND_GAP;
  // The middle of the gap between the two phones, never past the spot.
  const gapX = Math.min(avoid.x + avoid.w + AROUND_GAP, (avoid.x + avoid.w + x2) / 2);
  const r = Math.max(0, Math.min(14, (x2 - gapX) / 2, (below - y2) / 2));
  const inX = avoid.x + 24;
  return [
    `M${x1} ${y1}`,
    `C${(x1 + avoid.x) / 2} ${y1} ${(x1 + avoid.x) / 2} ${below} ${inX} ${below}`,
    `L${gapX - r} ${below}`,
    `Q${gapX} ${below} ${gapX} ${below - r}`,
    `L${gapX} ${y2 + r}`,
    `Q${gapX} ${y2} ${gapX + r} ${y2}`,
    `L${x2} ${y2}`,
  ].join(" ");
}
