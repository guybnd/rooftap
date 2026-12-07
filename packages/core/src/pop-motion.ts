// Pop motion (Hearth §8.2): how Pop's stickers move. Guy picked the moves on
// live demos on 2026-12-07: a spring between snappy and bouncy ("I do like
// when things have a punch to them") and a press that sinks a sticker onto
// its hard shadow. Both apps read these numbers, so a sticker moves the same
// way on the phone (Reanimated springs) and on web (CSS `linear()` easings).
//
// Worklet helpers come before anything that calls them (Reanimated reads a
// module top to bottom).

/**
 * A spring by feel. `response` is how long one swing would take with no
 * damping, in seconds: lower is quicker. `damping` is the damping ratio: 1
 * lands without passing its mark, lower passes it and swings back.
 */
export interface PopSpring {
  response: number;
  damping: number;
}

/**
 * Punchy, Pop's spring: quick, about 6% past its mark, back in one swing.
 * Snappy (0.4, 0.8) barely passes its mark and Bouncy (0.46, 0.55) swings
 * twice. Guy asked for the feel between the two.
 */
export const POP_SPRING: PopSpring = { response: 0.36, damping: 0.66 };

/** Punchy with its response scaled (0.5 is twice as quick) and, for a move that needs it, its own damping. */
export function popSpring(scale = 1, damping: number = POP_SPRING.damping): PopSpring {
  return { response: POP_SPRING.response * scale, damping };
}

/** The same spring as mass, stiffness and damping, for a physics animation (Reanimated's `withSpring`). */
export function springPhysics(spring: PopSpring): { mass: number; stiffness: number; damping: number } {
  const omega = (2 * Math.PI) / spring.response;
  return { mass: 1, stiffness: omega * omega, damping: 2 * spring.damping * omega };
}

/** Where a spring let go at 0 toward 1, at rest, is after `seconds`. Past 1 while it overshoots. */
export function springAt(spring: PopSpring, seconds: number): number {
  'worklet';
  if (seconds <= 0) return 0;
  const omega = (2 * Math.PI) / spring.response;
  const zeta = spring.damping;
  if (zeta < 1) {
    const damped = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * seconds);
    return 1 - decay * (Math.cos(damped * seconds) + ((zeta * omega) / damped) * Math.sin(damped * seconds));
  }
  if (zeta === 1) return 1 - Math.exp(-omega * seconds) * (1 + omega * seconds);
  const root = Math.sqrt(zeta * zeta - 1);
  const slow = omega * (zeta - root);
  const fast = omega * (zeta + root);
  return 1 - (fast * Math.exp(-slow * seconds) - slow * Math.exp(-fast * seconds)) / (fast - slow);
}

/** How far past its mark the spring goes at its furthest, as a share of the travel (0 for damping of 1 or more). */
export function springOvershoot(spring: PopSpring): number {
  if (spring.damping >= 1) return 0;
  return Math.exp((-Math.PI * spring.damping) / Math.sqrt(1 - spring.damping * spring.damping));
}

/** Seconds until the spring stays within `within` of its mark. */
export function springSettleSeconds(spring: PopSpring, within = 0.002): number {
  const step = spring.response / 200;
  let last = 0;
  // Ten swings is far past rest for any spring Pop uses.
  for (let t = step; t <= spring.response * 10; t += step) {
    if (Math.abs(springAt(spring, t) - 1) > within) last = t;
  }
  return last + step;
}

/**
 * The spring as a CSS transition: a duration and a `linear()` easing that
 * traces it, overshoot included. CSS has no spring of its own, so web plays
 * the curve the phone's spring draws.
 */
export function springCss(spring: PopSpring, points = 24): { ms: number; easing: string } {
  const seconds = springSettleSeconds(spring);
  const stops: string[] = [];
  for (let i = 0; i <= points; i++) {
    const value = i === points ? 1 : springAt(spring, (seconds * i) / points);
    stops.push(String(Math.round(value * 1000) / 1000));
  }
  return { ms: Math.round(seconds * 1000), easing: `linear(${stops.join(', ')})` };
}

/**
 * The press: a sticker with a hard shadow sinks onto it (1 is flat on the
 * shadow) and springs back up, straight, with no tilt.
 *
 * Guy's rule (2026-12-07): "if I come to swipe on a sticker, it shouldn't
 * press down unless I'm actually doing a press". So in a page that scrolls, a
 * sticker sinks only once the finger has rested on it for `restMs`. A finger
 * that is already moving (a row pull, a flick of the big card, a scroll)
 * never presses it. A tap too quick to press dips as the finger leaves, and
 * a sticker that was pressed and is then pulled away lets go without a
 * bounce. The tab bar and the roof button are not in a scroller: they sink
 * at once.
 */
export const POP_PRESS = {
  /** A finger rests this long before a sticker in a scrolling page sinks (Android's own tap timeout). */
  restMs: 100,
  /** A finger that has moved this far first is not pressing. */
  slopPx: 4,
  /** A press shows for at least this long, so a quick tap still dips. */
  minMs: 130,
  /** Sinking: quick, and it lands without a bounce. */
  down: popSpring(0.32, 1),
  /** Letting go: the sticker springs back up past its rest and settles. */
  up: popSpring(0.62, 0.5),
  /** Pulled away while pressed: back up at once, no bounce. */
  letGo: popSpring(0.2, 1),
  /** A tap too quick to press: down to `depth` over `inMs` as the finger leaves, then back up on `up`. */
  tap: { depth: 0.75, inMs: 70, up: popSpring(0.7, 0.45) },
} as const;
