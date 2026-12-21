// Pop meter hatch (components/meter-track.tsx): how many diagonal stripes a
// track of a given size needs. The stripes sit in a row that starts 6dp left
// of the track's inside and reaches 6dp past its top and bottom; each is
// 1.5dp wide with a 4dp gap and turned 35 degrees. The track clips them, so
// any stripe past its right edge draws nothing: this counts only the ones
// that can show, plus one spare. Plain numbers, so it is tested without a renderer.

/** The most stripes a track draws: the count every track drew before it was sized to fit. */
export const METER_MAX_STRIPES = 90;

const STRIPE_W = 1.5;
const GAP = 4;
const PITCH = STRIPE_W + GAP;
const ROW_LEFT = -6;
const ROW_OVERHANG = 6;
const BORDER = 2;
const ANGLE = (35 * Math.PI) / 180;

/** Stripes a track `width` by `height` dp (its outer box, outline included) needs to look the same as with all of them. */
export function meterStripeCount(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return METER_MAX_STRIPES;
  const inner = width - BORDER * 2;
  const rowHeight = height - BORDER * 2 + ROW_OVERHANG * 2;
  // How far a turned stripe reaches left of its centre line.
  const reach = (rowHeight / 2) * Math.sin(ANGLE) + (STRIPE_W / 2) * Math.cos(ANGLE);
  // Stripe i is centred at ROW_LEFT + STRIPE_W / 2 + i * PITCH; it shows while centre - reach < inner.
  const last = Math.floor((inner + reach - ROW_LEFT - STRIPE_W / 2) / PITCH);
  return Math.min(METER_MAX_STRIPES, Math.max(0, last + 1) + 1);
}
