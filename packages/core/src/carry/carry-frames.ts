// The moving part of carrying things to a target (HOUP-1129, HOUP-1130,
// HOUP-1131), frame by frame, once for both apps. A `CarryStage` holds every
// number in a box with a `value`: on the phone the boxes are Reanimated shared
// values and these run on its UI thread, on the web they are plain objects and
// a frame loop runs them. A frame says what happened (a new target under the
// finger, a thing that landed); the app then buzzes, draws or loads.
//
// Each worklet is declared above the ones that call it: the phone's compiler
// takes what a worklet names at the line it is declared on.
import { springAt } from '../pop-motion';
import {
  carryStep,
  dockGrow,
  dockPlaces,
  dockRoll,
  dockRollMost,
  dropPlaceAt,
  flightAt,
  flightBackMs,
  CARRY_HAND,
  CARRY_DOCK,
  CARRY_FLIGHT,
  CARRY_OPEN,
  CARRY_REST_MS,
  openedBox,
  planFlight,
  smoothStep,
  trail,
  type DragBox,
  type DropPlace,
  type DragPoint,
  type FlightPlan,
  type FlightPose,
} from './carry';
import { INTO_TILE } from './drop-strip';

/** A card's `paper` once its thing is in the target. */
export const GONE_IN = 2;

export const CARRY_PHASE = { rest: 0, carry: 1, home: 2, fly: 3, back: 4, tile: 5 } as const;

/** The home spring has settled by then. */
const HOME_MS = 700;
/** A fingertip's point sits a little above its middle, where the eye puts it. */
const POINT_UP = 12;

/** Every number of the move, each in the box `make` gives. */
export function makeCarryStage<B>(make: (first: unknown) => B) {
  const value = <T>(first: T) => make(first) as unknown as { value: T };
  return {
    phase: value<number>(CARRY_PHASE.rest),
    /** ms in this phase. */
    clock: value(0),
    /** The finger or the mouse, in the window. */
    x: value(0),
    y: value(0),
    lastX: value(0),
    speed: value(0),
    /** The furthest it has been from where it landed. */
    moved: value(0),
    /** 0 to 1 while a finger rests on a row before it lifts. */
    charge: value(0),
    lift: value(0),
    /** The cards, the lead first. `paper` runs 0 (a card) to 1 (a sheet of paper); GONE_IN hides it. */
    poses: value<FlightPose[]>([]),
    /** Where the cards were when they were let go. */
    from: value<FlightPose[]>([]),
    /** Where they go home to, or come back out to. */
    homes: value<FlightPose[]>([]),
    plans: value<(FlightPlan | null)[]>([]),
    /** 0 to 1: the paper in the target's slot. */
    drops: value<number[]>([]),
    landed: value(0),
    /** The window, and how far the phone's bottom edge lifts the dock. */
    screen: value({ width: 0, height: 0, lift: 0 }),
    /** 0 to 1: the target's gulp and the dust, started again by each thing that lands. */
    gulp: value(1),
    /** The place under the finger: `p:<id>` on the page, `d:<id>` in the dock, `t:<id>` in the web's side list. */
    over: value<string | null>(null),
    /** The place that is taking the things. */
    taking: value<string | null>(null),
    rested: value(0),
    /** The point has been off the strip at the top, so a thing picked up right under it is not dropped there. */
    stripArmed: value(false),
    rolled: value(0),
    grown: value<number[]>([]),
    /** 0 the tab bar is in its place, 1 it is out of the dock's way. */
    barAway: value(0),
    /** 0 the dock is where its own slide puts it, 1 it is out below the screen. */
    dockAway: value(0),
    /** The hop of a row whose thing just came back. */
    bump: value(1),
  };
}
export type CarryStage = ReturnType<typeof makeCarryStage>;

/** A card lying on its row. */
export function poseOn(box: DragBox): FlightPose {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2, scale: 1, lean: 0, paper: 0 };
}

/** Sets the stage for a new pile lying on `homes`. */
export function setCarryStage(stage: CarryStage, homes: FlightPose[]): void {
  stage.homes.value = homes;
  stage.poses.value = homes;
  stage.drops.value = homes.map(() => 0);
  stage.plans.value = homes.map(() => null);
  stage.landed.value = 0;
  stage.gulp.value = 1;
  stage.clock.value = 0;
  stage.rested.value = 0;
  stage.stripArmed.value = false;
  stage.rolled.value = 0;
  stage.grown.value = [];
  stage.speed.value = 0;
  stage.over.value = null;
  stage.taking.value = null;
}

/** Starts the way in from wherever the cards are now, `waitMs` from now. */
export function startFlight(stage: CarryStage, place: string, box: DragBox, waitMs: number): void {
  'worklet';
  stage.over.value = null;
  stage.taking.value = place;
  stage.landed.value = 0;
  stage.plans.value = stage.poses.value.map((pose) => planFlight(pose, box));
  stage.clock.value = -waitMs;
  stage.phase.value = CARRY_PHASE.fly;
}

export function startHome(stage: CarryStage): void {
  'worklet';
  stage.from.value = stage.poses.value;
  stage.over.value = null;
  stage.clock.value = 0;
  stage.phase.value = CARRY_PHASE.home;
}

/** The things let go over the Bin: they shrink into its tile. */
export function startIntoTile(stage: CarryStage, tile: DragBox): void {
  'worklet';
  stage.from.value = stage.poses.value;
  stage.homes.value = stage.poses.value.map((pose) => ({ ...pose, x: tile.x + tile.w / 2, y: tile.y + tile.h / 2 }));
  stage.over.value = null;
  stage.clock.value = 0;
  stage.phase.value = CARRY_PHASE.tile;
}

/** The things let go over `place`: finds the picture they fly to, in the dock or among the page's own (`pictures`, by place, as they are once open). */
export function flyTo(stage: CarryStage, place: string, pictures: readonly DropPlace[], dock: readonly string[], inner: boolean): void {
  'worklet';
  if (place[0] === 'd') {
    const at = dock.indexOf(place.slice(2));
    const item = dockPlaces(dock, stage.screen.value, { rolled: stage.rolled.value, inner, lift: stage.screen.value.lift })[at];
    if (item) {
      // The icon as it is now, grown under the thumb from its foot.
      const m = stage.grown.value[at] ?? 0;
      const k = 1 + CARRY_DOCK.grow.scale * m;
      const w = CARRY_DOCK.item.picture;
      const foot = item.y + item.h - CARRY_DOCK.grow.lift * m;
      startFlight(stage, place, { x: item.x + item.w / 2 - (w * k) / 2, y: foot - item.h * k, w: w * k, h: ((w * 62) / 76) * k }, 0);
      return;
    }
  }
  const picture = pictures.find((p) => p.id === place);
  if (picture) startFlight(stage, place, picture, 0);
  else startHome(stage);
}

/** Undo: the cards start as paper at the target and take the same way back. */
export function startBack(stage: CarryStage, place: string, box: DragBox): void {
  'worklet';
  stage.plans.value = stage.homes.value.map((pose) => planFlight(pose, box));
  stage.poses.value = stage.plans.value.map((plan, i) => (plan ? flightAt(plan, 1) : stage.homes.value[i]));
  stage.landed.value = 0;
  stage.taking.value = place;
  stage.clock.value = 0;
  stage.phase.value = CARRY_PHASE.back;
}

/** A target picture's box as a place to fly to: its id is the place's, its box the one it has once open. */
export function openPicture(place: string, picture: DragBox): DropPlace {
  // A target on a card is small, so it opens wider than one in a list.
  return { id: place, ...openedBox(picture, place[0] === 'p' ? CARRY_OPEN.growCard : CARRY_OPEN.grow) };
}

/**
 * Where a drop lands that no frame has looked at. A quick hand on a busy
 * device can let go before the first frame of its carry; what it dropped on is
 * then the target of the page that is where it let go. The dock was not on the
 * screen yet for such a hand, so nothing lands in it.
 */
export function quickDropAt(at: DragPoint, scene: { page: readonly DropPlace[]; docked: boolean; mouse: boolean }, screenHeight: number): string | null {
  return dropPlaceAt({ x: at.x, y: at.y - (scene.mouse ? 0 : POINT_UP) }, { dock: scene.docked ? [] : null, targets: scene.page }, screenHeight);
}

export interface CarryScene {
  /** What can be dropped on on the page, each `id` a place. */
  page: readonly DropPlace[];
  /** Share, Remind me, Just me and Bin at the top (drop-strip.ts). */
  strip?: readonly DropPlace[];
  dock: readonly string[] | null;
  /** The dock shows a target that was opened in it. */
  inner: boolean;
  mouse: boolean;
}

/**
 * One frame of carrying: the cards trail the finger, the dock rolls and grows,
 * and what is under the point opens. Says `over` when that changed and `rest`
 * when the finger has rested on it long enough to look inside.
 */
export function carryFrame(stage: CarryStage, scene: CarryScene, dt: number): 'over' | 'rest' | null {
  'worklet';
  const { page, strip, dock, inner, mouse } = scene;
  const screen = stage.screen.value;
  const finger = { x: stage.x.value, y: stage.y.value };
  stage.speed.value = trail(stage.speed.value, (finger.x - stage.lastX.value) / Math.max(dt, 1), dt, CARRY_HAND.speedLagMs);
  stage.lastX.value = finger.x;
  const frame = { finger, speed: stage.speed.value, lift: stage.lift.value, mouse, docked: dock !== null, over: stage.over.value !== null, screen, dtMs: dt };
  stage.poses.value = stage.poses.value.map((pose, i) => ({ ...carryStep(pose, i, frame), paper: 0 }));
  let places: DropPlace[] | null = null;
  if (dock) {
    const roll = dockRoll(finger, screen, dt);
    if (roll !== 0) stage.rolled.value = Math.min(dockRollMost(dock.length, screen.width, inner), Math.max(0, stage.rolled.value + roll));
    places = dockPlaces(dock, screen, { rolled: stage.rolled.value, inner, lift: screen.lift });
    const grown = stage.grown.value;
    stage.grown.value = places.map((p, i) => {
      const next = trail(grown[i] ?? 0, dockGrow(p.x + p.w / 2, finger, screen.height), dt, CARRY_DOCK.grow.lagMs);
      return next < 0.002 ? 0 : next;
    });
    for (const p of places) p.id = `d:${p.id}`;
  }
  const point = { x: finger.x, y: finger.y - (mouse ? 0 : POINT_UP) };
  if (!stage.stripArmed.value && (!strip || dropPlaceAt(point, { places: strip, targets: [] }, screen.height) === null)) stage.stripArmed.value = true;
  const over = dropPlaceAt(point, { places: stage.stripArmed.value ? strip : undefined, dock: places, targets: page }, screen.height);
  if (over !== stage.over.value) {
    stage.over.value = over;
    stage.rested.value = 0;
    return 'over';
  }
  // Only a target has something to look into.
  if (over === null || over[0] === 's' || stage.rested.value < 0) return null;
  stage.rested.value += dt;
  if (stage.rested.value < CARRY_REST_MS) return null;
  stage.rested.value = -1;
  return 'rest';
}

/** One frame of going home. True once every card is there. */
function homeFrame(stage: CarryStage): boolean {
  'worklet';
  const p = springAt(CARRY_HAND.home, stage.clock.value / 1000);
  const from = stage.from.value;
  stage.poses.value = stage.homes.value.map((to, i) => {
    const a = from[i] ?? to;
    return { x: a.x + (to.x - a.x) * p, y: a.y + (to.y - a.y) * p, scale: a.scale + (1 - a.scale) * p, lean: a.lean * (1 - p), paper: 0 };
  });
  return stage.clock.value >= HOME_MS;
}

/** One frame of the way into the bin. True once they are gone. */
function binFrame(stage: CarryStage, ease: (p: number) => number): boolean {
  'worklet';
  const t = Math.min(1, stage.clock.value / INTO_TILE.ms);
  const p = ease(t);
  const from = stage.from.value;
  // The card is already small over a tile, so it shrinks on from there.
  const fade = 1 - smoothStep(INTO_TILE.fadeFrom, 1, p);
  stage.poses.value = stage.homes.value.map((to, i) => {
    const a = from[i] ?? to;
    return { ...a, x: a.x + (to.x - a.x) * p, y: a.y + (to.y - a.y) * p, scale: a.scale + (1 - INTO_TILE.shrink - a.scale) * p, fade };
  });
  return t === 1;
}

/** One frame of the way in, each thing `staggerMs` after the one before. `ease` is CARRY_FLIGHT.bezier. True once the last one is in. */
function flyFrame(stage: CarryStage, ease: (p: number) => number): boolean {
  'worklet';
  const plans = stage.plans.value;
  const drops = [...stage.drops.value];
  let landed = 0;
  stage.poses.value = stage.poses.value.map((pose, i) => {
    const plan = plans[i];
    const t = stage.clock.value - i * CARRY_FLIGHT.staggerMs;
    if (!plan || t < 0) return pose;
    if (t < plan.ms) return flightAt(plan, ease(t / plan.ms));
    drops[i] = Math.min(1, (t - plan.ms) / CARRY_FLIGHT.dropMs);
    if (drops[i] === 1) landed += 1;
    return { ...flightAt(plan, 1), paper: GONE_IN };
  });
  stage.drops.value = drops;
  stage.landed.value = landed;
  return landed === plans.length;
}

/** One frame of the way back out. True once the last one is on its row. */
function backFrame(stage: CarryStage, ease: (p: number) => number): boolean {
  'worklet';
  let done = 0;
  stage.poses.value = stage.poses.value.map((pose, i) => {
    const plan = stage.plans.value[i];
    if (!plan) return pose;
    const t = stage.clock.value - i * CARRY_FLIGHT.staggerMs;
    if (t < 0) return pose;
    const p = Math.min(1, t / flightBackMs(plan));
    if (p === 1) done += 1;
    return flightAt(plan, ease(1 - p));
  });
  return done === stage.plans.value.length;
}

export type StageEvent = 'over' | 'rest' | 'landed' | 'home' | 'in' | 'back' | 'inTile' | null;

/** One frame of whatever phase it is in. `home`, `in`, `back` and `inTile` end it; `landed` says one more thing is in (`in` counts the last). */
export function stageFrame(stage: CarryStage, scene: CarryScene, ease: (p: number) => number, elapsedMs: number): StageEvent {
  'worklet';
  const phase = stage.phase.value;
  if (phase === CARRY_PHASE.rest || stage.screen.value.height === 0) return null;
  // A long gap (a busy moment) is not a jump.
  const dt = Math.min(34, elapsedMs);
  stage.clock.value += dt;
  if (phase === CARRY_PHASE.carry) return carryFrame(stage, scene, dt);
  const before = stage.landed.value;
  if (phase === CARRY_PHASE.tile) {
    if (!binFrame(stage, ease)) return null;
    stage.phase.value = CARRY_PHASE.rest;
    return 'inTile';
  }
  const done = phase === CARRY_PHASE.home ? homeFrame(stage) : phase === CARRY_PHASE.fly ? flyFrame(stage, ease) : backFrame(stage, ease);
  // So the next frame does not end it twice.
  if (done) stage.phase.value = CARRY_PHASE.rest;
  if (done) return phase === CARRY_PHASE.home ? 'home' : phase === CARRY_PHASE.fly ? 'in' : 'back';
  return stage.landed.value > before ? 'landed' : null;
}
