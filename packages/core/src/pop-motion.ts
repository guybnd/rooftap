// Pop motion (Hearth §8.2): how Pop's stickers move. Guy picked the moves on
// live demos on 2026-12-07: a spring between snappy and bouncy ("I do like
// when things have a punch to them") and a press that sinks a sticker onto
// its hard shadow. Both apps read these numbers, so a sticker moves the same
// way on the phone (Reanimated springs) and on web (CSS `linear()` easings).
//
// Worklet helpers come before anything that calls them (Reanimated reads a
// module top to bottom).
import { SWIPE_INTENT } from './swipe-intent';
import { cubicBezierEase } from './tokens';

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

/** Where a spring let go at 0 toward 1 is after `seconds`, from rest or already moving at `velocity` (travels a second). Past 1 while it overshoots. */
export function springAt(spring: PopSpring, seconds: number, velocity = 0): number {
  'worklet';
  if (seconds <= 0) return 0;
  const omega = (2 * Math.PI) / spring.response;
  const zeta = spring.damping;
  if (zeta < 1) {
    const damped = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * seconds);
    return 1 - decay * (Math.cos(damped * seconds) + ((zeta * omega - velocity) / damped) * Math.sin(damped * seconds));
  }
  if (zeta === 1) return 1 - Math.exp(-omega * seconds) * (1 + (omega - velocity) * seconds);
  const root = Math.sqrt(zeta * zeta - 1);
  const slow = omega * (zeta - root);
  const fast = omega * (zeta + root);
  return 1 - ((fast - velocity) * Math.exp(-slow * seconds) - (slow - velocity) * Math.exp(-fast * seconds)) / (fast - slow);
}

/** How far past its mark the spring goes at its furthest, as a share of the travel (0 for damping of 1 or more). */
export function springOvershoot(spring: PopSpring): number {
  if (spring.damping >= 1) return 0;
  return Math.exp((-Math.PI * spring.damping) / Math.sqrt(1 - spring.damping * spring.damping));
}

/** A name that changes under the eye (Tidy, HOUP-1133): the old one goes up and fades, the new one springs up into its place and the row's tile jumps. */
export const NAME_SWAP = { outMs: 100, by: 10, spring: popSpring(0.75, 0.55), tile: { from: 1.35, spring: popSpring(0.8, 0.45) } } as const;

/** A row's tile turns into a tick as the row is ticked: it pops in from this size (Guy's pick drag A of Dec 23 2026). `wash` is the picked colour's share of the row's fill. */
export const TICKED_TILE = { from: 0.6, spring: popSpring(0.75, 0.5), wash: 0.16 } as const;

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
  /**
   * The stamp slams on, as the mock's slam(st, 180, 2.6, -13, -7): after
   * `waitMs` it comes down from `fromScale` and `fromTiltDeg` to `squashTo`
   * and `tiltDeg` in `slamMs` (t squared), showing by `fadeBy` of the way.
   * That is the hit. Then in `backMs` it goes out to `overTo` by `overAt`
   * and back to 1.
   */
  waitMs: 180,
  fromScale: 2.6,
  fromTiltDeg: -13,
  tiltDeg: -7,
  slamMs: 195,
  squashTo: 0.86,
  fadeBy: 1.4,
  backMs: 105,
  overTo: 1.04,
  overAt: 0.55,
  /** Ink flying off the stamp's edge on the hit. */
  dust: { count: 12, ms: 280, gap: 9, grow: 0.5, fadeAt: 0.45 },
  /** Three marker ticks are drawn by the count, each one after the last. */
  ticks: { count: 3, drawMs: 180, gapMs: 90, afterMs: 120, tiltDeg: [-64, -29, 6] as const },
  /** The streak sticker springs on after the hit, turning about a point near its left end. */
  streakAfterMs: 330,
  streakFadeMs: 100,
  streak: popSpring(0.8, 0.55),
  streakFromScale: 0.3,
  streakTiltDeg: [14, 4] as const,
  streakOrigin: '15% 50%',
  /**
   * A tap peels the stamp off: the streak fades, the stamp lifts (its drop
   * grows by `peelDropPx`), then it flies off to the right and up.
   */
  streakOutMs: 140,
  /**
   * Not in the mock (it waited for a tap): the stamp peels itself off this long after the streak has
   * settled, so it never sits over the Next up card that Home's empty day shows under it (HOUP-904).
   */
  stayMs: 2500,
  peelLiftMs: 150,
  peelLiftTiltDeg: -12,
  peelScale: 1.06,
  peelDropPx: [8, 9] as const,
  peelFlyMs: 240,
  peelPastPx: 60,
  peelRisePx: 170,
  peelFlyTiltDeg: 12,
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
  /** The web's shake until its twin of `popHoldShake` is built: a fixed lean each way. */
  shakeDeg: 1.4,
  shakePx: 2,
  shakeStepMs: 52,
  /**
   * The shake as the mock draws it (30-phone.js holdCharge): still for the
   * first `quietMs`, so a tap never trembles, then it trembles faster and
   * harder as the hold fills, `hz[0]` swings a second at first and `hz[1]`
   * at the end. Let go early and it unwinds in `unwindMs`.
   */
  quietMs: 120,
  hz: [13, 24] as const,
  swing: { x: 3.1, y: 1.1, deg: 1.15 },
  unwindMs: 150,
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
 * Where the hold's shake puts a sticker `t` ms after the finger landed: the
 * mock's own sum, with the swing count integrated so it is a plain function
 * of time. Runs on the UI thread on the phone.
 */
export function popHoldShake(t: number): { x: number; y: number; deg: number } {
  'worklet';
  const { ms, quietMs, hz, swing } = POP_HOLD;
  const span = ms - quietMs;
  const over = Math.min(Math.max(t - quietMs, 0), span);
  const p = over / span;
  const a = p * (0.25 + 0.75 * p);
  const ang = ((2 * Math.PI) / 1000) * (hz[0] * Math.min(Math.max(t, 0), ms) + ((hz[1] - hz[0]) * over * over) / (2 * span));
  return { x: a * swing.x * Math.sin(ang), y: a * swing.y * Math.sin(ang * 1.31 + 0.7), deg: a * swing.deg * Math.sin(ang + 1.2) };
}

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
  maxPx: 200,
  /** An open line rests this far past its last command, clear of the row's lifted edge. */
  openGapPx: 10,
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

/** Corner radii of the move stickers (top left, top right, bottom right, bottom left): the mock's hand-cut shapes. */
/** How a view comes onto the page by itself: from this look to its own, on one tween. */
export interface PopEnter {
  ms: number;
  /** cubic-bezier control points. */
  bezier: readonly [number, number, number, number];
  from: { opacity: number; dy?: number; scale?: number; rotateDeg?: number };
}

/**
 * Where moved rows land (Guy's picks, Dec 8, pick page "Where moved rows land"):
 * a finished row peels off, the rows close up, and it comes back at the foot of
 * its day, faded (finish A). The page's own numbers.
 */
export const POP_ROW_BACK: PopEnter = { ms: 320, bezier: [0.3, 1.4, 0.5, 1], from: { opacity: 0, dy: 10, scale: 0.96 } };

/** A day line that is not on the page sticks on when a row is carried to it (noline B). */
export const POP_DAY_LINE_IN: PopEnter = { ms: 320, bezier: [0.3, 1.6, 0.5, 1], from: { opacity: 0, scale: 0.6, rotateDeg: -6 } };

export const POP_MOVE_CORNERS = {
  act: [16, 19, 15, 20] as const,
  cmd: [15, 18, 14, 19] as const,
};

/**
 * The peel as the mock draws it (30-phone.js swipeOpen, foldAt, peelSet, cmdPut,
 * swipeEnd, swipeDo, stampCmd). The sticker never moves: a fold line comes in
 * from the pulled side, what is behind it is hidden, and a strip of the
 * sticker's back lies folded over in front of it. Commands land one by one on
 * the tray as the fold uncovers them.
 */
export const POP_PEEL_FOLD = {
  /** Not the mock's: a stamped row still on the page this long after the hit did not finish, so it comes back down. */
  giveUpMs: 3000,
  /** The pull that lands the first command (the mock's SW_T + 2), whatever its word's width: it says what is coming. */
  showPx: 74,
  /** The pull that arms it, so letting go does it. Longer than the mock's, which armed as it landed (HOUP-1163). */
  armPx: SWIPE_INTENT.armPx,
  /** The second command lands this much further on than the first: far enough past `armPx` to let go in between. */
  nextPx: 104,
  /** A command lands once the fold is this far past its far edge, and leaves once the fold is back within `leavePx`. */
  landPx: 10,
  leavePx: 2,
  /** An open line rests this far past its last command. Past it a pull only gives `give` of itself. */
  linePx: 16,
  give: 0.3,
  /** The fold line leans: `leanPx` + `leanExtraPx` of sideways run at the start, down to `leanPx` once the fold is `leanOverPx` in. */
  leanPx: 4,
  leanExtraPx: 7,
  leanOverPx: 90,
  /** The folded strip: `lipPx` wide, plus `lipPer` of the fold, up to `lipMaxPx`. */
  lipPx: 5,
  lipPer: 0.1,
  lipMaxPx: 22,
  /** The sticker's outline for the folded strip, a rounded box of this radius. */
  cornerPx: 21,
  /** The strip's shadow, offset from it. */
  lipShadow: [3, 4] as const,
  // The strip's fill (the mock's `--flap`) is the look's `flap` and `flapOnWhite` (pop-look.ts).
  /** A command: its height, the gap between two, its drop at rest. */
  cmdHeightPx: 40,
  cmdGapPx: 7,
  cmdDrop: [3, 4] as const,
  /** It lands from half size and three times its lean, and pops away the same way. */
  cmdFromScale: 0.5,
  cmdTiltDeg: [-4, 3] as const,
  cmdIn: popSpring(0.6, 0.5),
  cmdOut: popSpring(0.4, 1),
  /** Armed (one showing, pulled past `armPx`): it grows 13% and turns to -6 degrees. */
  cmdArm: popSpring(0.5, 0.5),
  armGrow: 0.13,
  armTiltDeg: -6,
  /** Let go: back down, out to the open line, or (Done) the rest peels off past the far side. */
  back: popSpring(1, 0.86),
  park: popSpring(1),
  off: popSpring(0.9, 1),
  offPastPx: 40,
  /** The sticker thuds as it goes back down from a pull longer than this. */
  thudPastPx: 30,
  thud: 0.45,
  /** Done: the command hops to the middle of the place and is stamped there. */
  stampHop: popSpring(0.7, 0.85),
  stampMs: 210,
  stampUpAt: 0.45,
  stampUp: 1.5,
  stampDown: 0.9,
  stampTiltDeg: -7,
  stampSettleMs: 105,
  stampOver: 1.05,
  stampDust: 9,
  /** After the hit: the peel has this long to finish, then the place waits and closes. */
  offRaceMs: 420,
  goneWaitMs: 430,
} as const;

/** Where the fold is after a pull of `a` px. `fs` are the folds that land each command, `line` the open line's rest. */
export function popPeelFoldAt(a: number, fs: readonly number[], line: number): number {
  'worklet';
  const show = POP_PEEL_FOLD.showPx;
  const f0 = fs.length > 0 ? fs[0] : show;
  const m = fs.length > 1 ? (fs[1] - fs[0]) / POP_PEEL_FOLD.nextPx : 1;
  const f = a <= show ? (a * f0) / show : f0 + (a - show) * m;
  return f <= line ? f : line + (f - line) * POP_PEEL_FOLD.give;
}

/** The fold line where it crosses the sticker's middle, and its lean in radians. Measured from the pulled side. */
export function popPeelEdge(f: number, h: number): { x: number; lean: number } {
  'worklet';
  const P = POP_PEEL_FOLD;
  const sl = P.leanPx + P.leanExtraPx * (1 - Math.min(1, Math.max(0, f / P.leanOverPx)));
  const tx = f + sl - 6;
  const L = Math.hypot(h, 2 * sl);
  const e = 1.25 / (h / L);
  return { x: tx - e - sl, lean: Math.atan2(2 * sl, h) };
}

/**
 * The folded strip of the sticker's back, as an SVG path in the sticker's own
 * box (`dir` 1 for a pull to the right). Empty while there is none.
 */
export function popPeelLip(f: number, w: number, h: number, dir: number): string {
  'worklet';
  const P = POP_PEEL_FOLD;
  if (f < 0.5 || w <= 0 || h <= 0) return '';
  const sl = P.leanPx + P.leanExtraPx * (1 - Math.min(1, Math.max(0, f / P.leanOverPx)));
  const tx = f + sl - 6;
  const L = Math.hypot(h, 2 * sl);
  const nx = h / L;
  const ny = (2 * sl) / L;
  const sd = (x: number, y: number) => (x - tx) * nx + y * ny;
  // The sticker's outline, clockwise from the left end of its top left corner (the mock's rrPts, 5 steps a corner).
  const r = Math.min(P.cornerPx, w / 2, h / 2);
  const out: number[][] = [];
  const arc = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 5; i++) {
      const a = a0 + ((i / 5) * Math.PI) / 2;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  arc(r, r, Math.PI);
  arc(w - r, r, -Math.PI / 2);
  arc(w - r, h - r, 0);
  arc(r, h - r, Math.PI / 2);
  // The part of a polygon where sd >= k (above) or sd <= k.
  const cut = (poly: number[][], k: number, above: boolean) => {
    const res: number[][] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const sa = sd(a[0], a[1]) - k;
      const sb = sd(b[0], b[1]) - k;
      const ia = above ? sa >= 0 : sa <= 0;
      const ib = above ? sb >= 0 : sb <= 0;
      if (ia) res.push(a);
      if (ia !== ib) {
        const t = sa / (sa - sb);
        res.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return res;
  };
  const lw = Math.min(P.lipMaxPx, Math.max(P.lipPx, P.lipPx + f * P.lipPer));
  const band = cut(cut(out, 0, false), -lw, true);
  if (band.length < 3) return '';
  let d = '';
  for (let i = 0; i < band.length; i++) {
    const p = band[i];
    const s2 = 2 * sd(p[0], p[1]);
    const x = p[0] - s2 * nx;
    const y = p[1] - s2 * ny;
    d += (i ? 'L' : 'M') + (dir > 0 ? x : w - x).toFixed(1) + ' ' + y.toFixed(1);
  }
  return d + 'Z';
}

/**
 * The tab sweep (Guy's pick "tabs" A, 2026-12-07): the marker is dragged
 * across the bar to the tapped tab, its glyph hops, and the bar takes the new
 * page's colour from under that tab. His note on it: "Just allow to c cancel
 * it with the animation settings", so the page's own sweep can be switched
 * off while the bar keeps its move.
 */
/**
 * A hop (the picked mock's HOP): a thing crouches, jumps and lands. Key
 * times, then how far up it is (px, negative is up) and how wide and tall it
 * is at each. Linear between the keys.
 */
export const POP_HOP = {
  at: [0, 0.15, 0.45, 0.75, 1],
  y: [0, 0, -10, 0, 0],
  scaleX: [1, 1.08, 0.96, 1.05, 1],
  scaleY: [1, 0.9, 1.06, 0.94, 1],
} as const;

/**
 * A page arrives (Guy's round 2 pick "arrive" A, the mock's enter): its
 * stickers land one after another from a little above, a little big, on the
 * spring at 0.8 of Punchy, each fading in over `fadeMs`.
 */
export const POP_ARRIVE = { fromPx: -16, fromScale: 1.07, fadeMs: 110, firstMs: 70, stepMs: 72, spring: popSpring(0.8) } as const;

/** One hop takes this long. */
export const POP_HOP_MS = 500;

/**
 * All clear's hit on the page (the picked mock's allClear): the page drops
 * `joltPx` over `joltMs` and springs back, and every sticker on screen hops
 * once, each `hopPerPx` ms later for every px it is from the stamp's middle.
 */
export const POP_CLEAR_HIT = { joltPx: 7, joltMs: 60, back: popSpring(0.8, 0.32), hopPerPx: 0.55 } as const;

export const POP_TABS = {
  /** The smear: how long the whole drag takes. */
  smearMs: 330,
  /** The leading edge is there by halfway; the trailing edge sets off later. */
  leadBy: 0.5,
  tailFrom: 0.22,
  /** The new colour is fully mixed in by this point of the smear. */
  colourBy: 1 / 1.4,
  /** The glyph's hop: when it starts and how long it takes. It turns on its foot and goes `hopBy` of POP_HOP's height. */
  hopAtMs: 120,
  hopMs: 460,
  hopBy: 0.7,
  /** The bar's new colour floods out from the tapped tab. */
  floodMs: 380,
  floodPx: 430,
  /** The page's own sweep: the old page's stickers leave, the new ones land. */
  outMs: 150,
  outStepMs: 16,
  outPx: 70,
  outTiltDeg: 2,
  inPx: 64,
  inTiltDeg: 2.5,
  inStepMs: 44,
  inFadeMs: 100,
  /** A sticker lands on the spring at 0.8 of its response (the mock's `spr(.., { rs: 0.8 })`), with Punchy's own damping. */
  in: popSpring(0.8),
  /** No sticker waits longer than this many steps to leave; the new page starts landing `outWaitMs` after the last one set off. */
  outCap: 7,
  outWaitMs: 160,
} as const;

/**
 * Page doodles draw in (Guy's pick "style" C on the graffiti draw-in page,
 * 2026-12-20): on a page switch, a marker swipe uncovers each of the new
 * page's doodles in the direction you moved, top first, one `stepMs` after
 * another. They start at the tap ("Ideally they would draw before the page
 * elements do"), so they are drawn before the new stickers land
 * (POP_TABS.outWaitMs), while the old page's doodles fade out over `outMs`.
 * The mock's own values.
 */
export const POP_GRAFFITI_IN = {
  startMs: 0,
  stepMs: 44,
  wipeMs: 320,
  /** The swipe's curve, cubic-bezier(x1, y1, x2, y2). */
  ease: [0.2, 0.7, 0.2, 1],
  outMs: 150,
} as const;

/** When the last of `count` doodles is fully drawn, in ms after the tap. */
export function popGraffitiInMs(count: number): number {
  'worklet';
  const g = POP_GRAFFITI_IN;
  return count <= 0 ? 0 : g.startMs + (count - 1) * g.stepMs + g.wipeMs;
}

/**
 * How far the swipe has uncovered doodle `index` (top first, 0 based), 0 to
 * 1, `ms` after the tap. Eased on the swipe's curve.
 */
export function popGraffitiReveal(index: number, ms: number): number {
  'worklet';
  const g = POP_GRAFFITI_IN;
  const t = (ms - g.startMs - index * g.stepMs) / g.wipeMs;
  return cubicBezierEase(g.ease[0], g.ease[1], g.ease[2], g.ease[3], t);
}

/**
 * The slap (Guy's pick "slap" A, 2026-12-07): a to-do just added comes down
 * onto the list as a sticker, held a little above it and tilted, and is
 * slapped on. It squashes as it hits and the stickers under it are knocked
 * down a touch. Distances are px, angles degrees.
 */
export const POP_SLAP = {
  /** Where the sticker starts: this far above its place, this big, at this tilt. */
  fromPx: 46,
  fromScale: 1.05,
  fromTiltDeg: -4,
  /** The tilt it has swung to just before it hits. */
  hitTiltDeg: 2.5,
  /** The way down, then the hit. */
  flyMs: 300,
  hitMs: 70,
  /** The squash at the hit: wider and flatter, back to rest over `squashMs`. */
  squashX: 1.035,
  squashY: 0.92,
  squashMs: 180,
  /** It fades in over this share of the way down. */
  fadeBy: 0.3,
  /**
   * From the Add sheet (the picked mock's addItem): the words lift off the
   * field as a sticker, the sheet goes away under it, the list makes room,
   * the sticker flies over in an arc and is slapped on.
   */
  field: {
    /** Lifting off the field: up to `fromScale` and `fromTiltDeg`, its shadow out to `shadow` times, faded in by a third of the way. */
    liftMs: 150,
    shadow: 2,
    fadeBy: 1 / 3,
    /** The flight: this long, an arc this high, a little bigger at the top of it. */
    flyMs: 430,
    arcPx: 46,
    arcScale: 0.03,
    /** The list makes room this long after the flight starts. */
    roomWaitMs: 130,
    room: popSpring(0.8, 1),
    /** The page moves so the place is between these two lines of the screen. */
    viewTopPx: 150,
    viewBottomPx: 500,
  },
  /** The landing: the shadow springs open, the rows under it get a nudge each a beat apart, the one above a small one. */
  land: {
    shadow: popSpring(0.7, 0.5),
    belowPx: [5, 4, 3, 2] as const,
    belowStepMs: 28,
    abovePx: -3,
    dustCount: 10,
  },
} as const;

/**
 * A held row lifts off the page (Guy's pick "peel" A, 2026-12-07): "hold a
 * row and it peels up, with its moves as stickers around it". After the
 * hold's pop the sticker comes up off its shadow, the page dims, and the
 * row's moves fly out of it into a line above it. Phone and web read the
 * same numbers. Distances are px, angles degrees.
 */
export const POP_LIFT = {
  /** The sticker comes up: how far, how much bigger, its lean, and the kick it starts with. */
  risePx: { x: 3, y: 4 },
  scale: 1.03,
  tiltDeg: -1.2,
  kick: popSpring(0.6, 0.42),
  kickVelocity: 4,
  /** Its hard shadow gets this much longer when lifted (1.4 = 2.4 times). */
  shadowGrow: 1.4,
  /** The shake lets go in one last wobble. */
  wobbleDeg: 1.5,
  wobble: popSpring(0.5, 0.3),
  /** Dropping back onto the page. */
  settle: popSpring(0.7, 0.5),
  /** Made mine: the person's mark springs in on the row. */
  mine: popSpring(0.7, 0.5),
  // The page washes out under it in the look's `scrim` (pop-look.ts), as far as the sticker is up.
  /** Ink flies off as it pops. */
  dust: { count: 10, ms: 280, gap: 9, grow: 0.5, fadeAt: 0.45 },
  /** The rows next to it get a nudge: the one above, the one below, and the one after that a beat later. */
  nudge: { abovePx: -4, belowPx: 5, nextPx: 2.5, nextWaitMs: 30, spring: popSpring(0.6, 0.5) },
  /** The line of moves: above the row, or below a row this near the top. */
  barRisePx: 62,
  barDropPx: 20,
  barFlipPx: 170,
  /** A move sticker: its height, the gap between two, its drop, and how far the drop springs past its size. */
  actHeightPx: 44,
  actGapPx: 8,
  actDropMax: 1.25,
  /** Each move flies out of the row: the first after `actFirstMs`, the rest `actStepMs` apart. */
  actFirstMs: 40,
  actStepMs: 38,
  actFadeMs: 90,
  actFromScale: 0.4,
  act: popSpring(0.75, 0.6),
  /** Its lean when out; it starts at three times that and rests at half. */
  actTiltDeg: [-5, 3, -3, 5] as const,
  /** The moves' colours: the sticker by day, then the sticker and its drop as a dark look's block colours. */
  actFill: {
    done: { day: '#c4f030', night: 'lemon', nightDrop: 'pink' },
    tomorrow: { day: '#bcdcff', night: 'cyan', nightDrop: 'pink' },
    mine: { day: '#ffe566', night: 'lavender', nightDrop: 'mint' },
    /** HOUP-892: the lift's Comment move takes Mine's sticker colours. */
    comment: { day: '#ffe566', night: 'lavender', nightDrop: 'mint' },
    more: { day: '#ffffff', night: 'pink', nightDrop: 'cyan' },
  },
  /** Reach of a move for the finger that slides onto it. */
  actReachPx: { x: 5, y: 12 },
  /** A picked move: a beat, the moves go back in, then the sticker leaves. */
  pickWaitMs: 110,
  /**
   * Not the mock's (the mock draws in a browser that is never behind): the app draws the
   * lift this long into a hold, unseen, so it is ready at the pop. Past the shake's quiet
   * start, so a tap or a scroll never pays for it.
   */
  aheadMs: 150,
  actsOutMs: 130,
  /** Done: the stamp waits this long, the stamped sticker is held after the hit, then peels off. */
  stampWaitMs: 120,
  /** The pen line through the words as the stamp sets off: its thickness, where it runs on the words' height, how long it takes to draw. */
  pen: { px: 1.8, at: 0.58, ms: 150 },
  stampHoldMs: 520,
  /** Peeling off the page: its bottom left corner stays, the rest lifts, then it is gone past the edge. */
  peelLiftMs: 150,
  peelLiftPx: 10,
  peelLiftTiltDeg: -5,
  peelLiftScale: 0.04,
  peelShadow: 2.4,
  peelFlyMs: 240,
  peelPastPx: 90,
  peelRisePx: 150,
  peelSpinDeg: 21,
  /** Tomorrow: the sticker is carried over to tomorrow in an arc and put down there. */
  carryMs: 440,
  /** This far into the carry the sticker takes the look of the rows where it is going (the mock's class 'w' at 230 ms). */
  carryLookMs: 230,
  carryUp: 1.25,
  carryArcPx: 26,
  carryTiltDeg: 2,
  carryLandMs: 70,
} as const;
