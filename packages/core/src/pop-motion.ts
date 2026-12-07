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

/**
 * The big card as a stack (Guy's pick "stack", 2026-12-07): Home's big card
 * is the top of a stack of stickers. The cards under it show an edge each,
 * where a lone card has its hard shadow. Flick the top one away and it goes
 * to the back. Pull the other way and the one before comes back on top.
 * Distances are px, speeds px a second.
 */
export const POP_STACK = {
  /** How many cards show an edge under the top one. */
  depth: 2,
  /**
   * A drag this far, or a flick this fast, sends the top card to the back. A
   * thumb flick is short and quick, so the speed is what usually carries it:
   * on a phone a flick of this length runs at about 1000 px a second.
   */
  nextAt: 60,
  nextFlick: 320,
  /** A pull this far the other way, or that fast, brings the card before back. */
  backAt: 52,
  backFlick: 320,
  /** Under the finger the stack follows the drag: `dragShare` of a step after `dragSpan` px. */
  dragSpan: 190,
  dragShare: 0.8,
  backSpan: 240,
  backShare: 0.6,
  /** The top card leans one degree for each `tiltPer` px, to `tiltMax` under the finger and `tiltOut` in flight. */
  tiltPer: 28,
  tiltMax: 10,
  tiltOut: 16,
  /** It flies its own width and this much more. */
  flyPast: 90,
  /** A tap on the strip sends the top card off at this speed, as a flick would. */
  tapFlick: 900,
  /** The card that comes back waits this far past the edge and moves `backGain` px for each px of pull. */
  backWait: 60,
  backLead: 30,
  backGain: 1.5,
  /** It leans one degree for each `backTiltPer` px it still has to go, to `backTiltMax`. */
  backTiltPer: 40,
  backTiltMax: 9,
  /** The top card gives this share of a pull the other way. */
  backGive: 0.12,
  /** One card alone gives this share of a drag and leans one degree for each `loneTiltPer` px. */
  loneGive: 0.25,
  loneTiltPer: 160,
  /** The card in flight (no bounce), the stack as it steps, and the card that lands. */
  fly: popSpring(0.9, 1),
  step: popSpring(0.85),
  land: popSpring(0.85),
  /** The landing knocks the stack this deep (1 is flat on its drop). */
  landThud: 0.7,
} as const;

/**
 * Done on the big card (Guy's pick "stamp", 2026-12-07): the slide lands,
 * Done is stamped on the card (the slam is `DONE_STAMP`), the count rolls,
 * a corner of the card lifts and the card flies off. The next card pops up
 * from under it.
 */
export const POP_CARD_STAMP = {
  /** After the slide lands, before the stamp drops. */
  delayMs: 40,
  /** The stamped card stays this long after the hit. */
  holdMs: 460,
  /** A corner lifts: how long, the lean, the growth, the rise, and how far the shadow reaches (1 is at rest). */
  liftMs: 150,
  liftTiltDeg: -5,
  liftScale: 1.04,
  liftRise: 10,
  liftShadow: 2.4,
  /** Then the card flies off up and to the right. */
  flyMs: 240,
  flyPast: 90,
  flyRise: 150,
  flyTiltDeg: 16,
  /** The stack steps up this long after the corner starts to lift. */
  stepAfterMs: 110,
  /** With no card left, the big card's place closes over this long. */
  closeMs: 280,
  /** Ink ticks fly off the stamp on the hit: how many, how long, how far from its edge they start, and how much further they go. */
  dust: { count: 7, ms: 280, gap: 9, grow: 0.5, fadeAt: 0.45 },
  /** The check in the slide's knob springs up from this size as the slide lands. Pop has no burst. */
  check: { from: 0.4, spring: popSpring(0.7, 0.42) },
} as const;

/** Home's count rolls to its new number on this spring when a card is stamped Done. */
export const POP_COUNT_ROLL = popSpring(0.9);

/**
 * All clear under Pop: Home stays where it is and one big stamp lands on it
 * (pick "clear", 2026-12-07). Ink flies off the stamp, three marker ticks
 * are drawn by the count, and a streak sticker follows. A tap peels the
 * stamp off.
 */
export const POP_ALL_CLEAR = {
  /** The stamp drops in: it starts this much bigger and leaning, and lands on this spring. */
  fromScale: 2.6,
  fromTiltDeg: -16,
  tiltDeg: -7,
  dropMs: 280,
  /** Where in the drop it hits the page. The buzz and everything below start here. */
  hitAt: 0.66,
  land: popSpring(0.44, 0.52),
  /** Ink flying off the stamp's edge on the hit. */
  dust: { count: 12, ms: 320, gap: 10, grow: 0.6, fadeAt: 0.45 },
  /** Three marker ticks are drawn by the count, each one after the last. */
  ticks: { count: 3, drawMs: 180, gapMs: 90, afterMs: 120, tiltDeg: [-64, -29, 6] as const },
  /** The streak sticker slaps down after the stamp. */
  streakAfterMs: 330,
  streakFromScale: 1.5,
  /** The stamp peels off on a tap. */
  peelMs: 240,
  peelTiltDeg: 14,
  peelRise: 120,
} as const;

/** From the hit until the card has left and, when it was the last one, its place has closed. */
export const POP_CARD_LEAVE_MS = POP_CARD_STAMP.holdMs + POP_CARD_STAMP.liftMs + POP_CARD_STAMP.flyMs + POP_CARD_STAMP.closeMs;

/**
 * Hold a row under Pop (pick "hold" A, 2026-12-07): the sticker shakes
 * where it is, the buzz builds under it, and then it pops free and lifts
 * with its commands under it. A press shorter than this is still a tap and
 * opens the item.
 */
export const POP_HOLD = {
  /** How long the hold takes from the finger landing to the pop. */
  ms: 420,
  /** The shake: how far it leans each way, and how long one lean takes. */
  shakeDeg: 1.4,
  shakePx: 2,
  shakeStepMs: 52,
  /**
   * The buzz under it is the + button's zipper ramp, squeezed into the hold
   * by `askHoldZipperMs`, so it starts quiet and a tap makes no sound.
   */
  /** The pop itself, as a vibration pattern. */
  popPattern: [120, 50, 35] as const,
  /** Then the sticker lifts off the page: how far, how much bigger, and on what spring. */
  liftPx: 10,
  liftScale: 1.03,
  lift: popSpring(0.34, 0.6),
} as const;

/**
 * The peel swipe under Pop (pick "swipe" A, 2026-12-07). Pulling a row no
 * longer slides the whole sticker off a block: the pulled side peels up and
 * a line of command stickers shows on the hatched tray under it. One sticker
 * showing means it is armed, so letting go does that command in one move.
 * Pull on until the second lands and the line stays open for a tap.
 *
 * Right: Done, then Mine. Left: Tomorrow, then Later.
 */
export const POP_PEEL = {
  /** The pull that lands the first command sticker, and each one after it. */
  stepPx: 72,
  /** How far a pull can go. */
  maxPx: 190,
  /** The fold runs ahead of the finger by this much, so a sticker lands on the step. */
  leadPx: 18,
  /** The peeled side lifts: its lean at a full step, and the shadow it throws. */
  foldDeg: 13,
  foldShadow: 2.2,
  /** The springs for the fold under the finger and for the row coming back. */
  fold: popSpring(0.3, 0.74),
  back: popSpring(0.36, 0.72),
  /** A buzz as a sticker lands, and a firmer one as it arms. */
  landMs: 8,
  armMs: 15,
  /** How long a command sticker takes to slap onto the tray. */
  slapMs: 150,
  slapFromScale: 1.35,
  /** An open line closes over this long, on a tap elsewhere or a scroll. */
  closeMs: 180,
} as const;
