// Carrying things by hand into something else on the phone (HOUP-1129,
// HOUP-1130, HOUP-1196, Guy's picks drag A and fly A of Dec 23 2026). Hold a
// thing and it lifts under the finger. The targets on the page open as it passes
// over them. When they are off the screen they rise from the bottom as a dock,
// the likely one first. Let go and the thing turns to paper, flies in and the
// target swallows it. Hold and let go in place and the row's menu opens. While
// something is in hand, the page's places come down at the top (HOUP-1136). Hold
// a target and it shows what is inside (HOUP-1135). Slide onto one of those and let
// go to open it. Let go beside them and they stay (HOUP-1199): tap one to open it,
// drag one out, or drag the target itself into another one. The numbers and sums are core's carry.ts, shared
// with the web.
//
// Nothing here knows what is carried. A page's `source` says what its things and
// targets are, draws them and does the move (Documents: files into folders).
//
// - `CarryArea` wraps a list. It owns one gesture for the whole list, so
//   a row costs nothing more, and it asks its `source` where things are only
//   when a finger rests.
// - `useCarriedRowStyle` is what each row wears: it trembles, fades and hides with its thing.
// - `CarryHost` sits once at the app's root and draws the carried cards
//   and the dock above everything. It draws nothing at rest.
// - `CarryAside` wraps the tab bar, which steps aside for the dock.
// - `flyInto` and `flyBackOut` play the same flight for a move from a menu
//   and for its Undo.
import * as React from 'react';
import { BackHandler, Dimensions, Keyboard, View } from 'react-native';
import { Gesture, GestureDetector, State } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  measure,
  runOnJS,
  runOnUI,
  setGestureState,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type AnimatedRef,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CARRY_HAND,
  CARRY_DOCK,
  CARRY_FLIGHT,
  CARRY_FLIGHT_BACK,
  CARRY_HOLD,
  CARRY_OPEN,
  LOOK_INSIDE,
  CARRY_PHASE,
  GONE_IN,
  dropStrip,
  dropTileOf,
  flyTo,
  peekPartAt,
  stageFrame,
  PAGE_HEAD,
  lookInside,
  targetsSeen,
  holdTremble,
  openPicture,
  paperLook,
  peekFan,
  poseOn,
  setCarryStage,
  springPhysics,
  startBack,
  startIntoTile,
  startFlight,
  startHome,
  type CarryScene,
  quickDropAt,
  type DragBox,
  type DropPlace,
  type CarriedItem,
  type CarryDock,
  type CarrySession,
  type CarryTarget,
  type LookInsideSession,
  type PageTarget,
} from '@homeup/core';
import * as haptics from '../lib/haptics';
import { useStableFns } from '../lib/row-kit';
import { carryStage, carryStore, peekStage, type CarryStage, type CarryTile } from '../lib/carry-stage';
import { useLoopsAwake } from '../primitives/use-loop';
import { usePopPage } from '../theme/sketch';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { DropStrip } from './drop-strip';
import { DOCK_IN, DOCK_OUT, CarryCardFace, CARRY_CARD_CORNERS, CarryDocks, useFloatStyle } from './carry-dock';
import { LookInside } from './look-inside';
import { SectionProvider, useSectionId } from './section-glow';
import { Text } from './text';

const { ms: HOLD_MS, trembleAtMs: TREMBLE_AT_MS } = CARRY_HOLD;
/** With nothing under the finger by then, the touch is the page's. */
const LAST_LOOK_MS = 340;
const LIFT = { ...springPhysics(CARRY_HAND.lift.spring), velocity: CARRY_HAND.lift.velocity };
const BADGE = springPhysics(CARRY_HAND.badge);
const TABS_OUT = springPhysics(CARRY_DOCK.tabsOut);
const BUMP = springPhysics(CARRY_FLIGHT_BACK.bounce);
const FLY_EASE = Easing.bezierFn(...CARRY_FLIGHT.bezier);
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
/** A card sent from a menu lifts this long before it flies. */
const SEND_LIFT_MS = 130;
/** How long the list gets to lay out rows that came back, and how often it is asked. */
const LAID_OUT_MS = 60;

// Taken out of their module here: a worklet copies what it names, and that would be the whole module.
const { tick, commit } = haptics;
const { callLanded, clearStates, putStripAway, shutThen, stopShut, untilLanded, session: getSession, setTargetStates, setRowStates, setSession, useRowState, useSession } = carryStore;

/** The list's gesture lets this touch go: there is nothing to hold under it, so the page's own presses and its scroll keep it. */
function letPass(handlerTag: number): void {
  'worklet';
  setGestureState(handlerTag, State.FAILED);
}

// ── The page's side ─────────────────────────────────────────────────────────

/** What a held target shows. */
export type CarryLook = Pick<LookInsideSession, 'items' | 'line'> & { target: CarryTarget };

/** Where things are and what they do. Asked when a finger rests on the list, never while it scrolls. Points and boxes are in the list's own frame. */
export interface CarrySource {
  /** The part above the rows (the search field, the filters), whose holds are its own. */
  head: AnimatedRef<Animated.View>;
  /** What is under a point: a thing to pick up, a target to look inside (`key` is its own, for when it is carried itself), something else with a hold of its own, or nothing. */
  at: (x: number, y: number) => { item: string } | { target: string; key: string } | { hold: () => void } | null;
  /** What a hold on this one picks up, the held one first: it alone, or every ticked thing. */
  held: (key: string) => string[];
  /** A thing or a target as it is carried, with its row's or card's box while the list has drawn it. */
  item: (key: string) => CarriedItem | null;
  /** What a held target shows, and where all of it and its picture are. */
  look: (targetId: string) => (CarryLook & { card: DragBox; picture: DragBox }) | null;
  /** The targets the list has drawn that can take these, and the box around them all. No keys: every target. */
  page: (keys?: string[]) => { targets: PageTarget[]; around: DragBox | null };
  /** The dock for these, or null when there is no target to offer. */
  dock: (keys: string[]) => CarryDock | null;
  /** The dock of a target that holds targets, or null. */
  inside: (targetId: string, keys: string[]) => CarryDock | null;
  /** Let go over a target. They are on their way in; put them there now. */
  onDrop: (keys: string[], targetId: string, landed: Promise<void>) => void;
  /** The places at the top for these. */
  tiles: (keys: string[]) => CarryTile[];
  /** Let go over one of those. `home` ends when the cards are back on their rows, or in the tile. */
  onTile: (keys: string[], tileId: string, home: Promise<void>) => void;
  /** A hold that was let go in place: the row's menu. */
  onMenu: (key: string) => void;
  /** One that was picked out of a look inside, or the target itself: opens it, as a tap on its row or card does. */
  onOpen: (key: string) => void;
}

/** The area on the screen: its page's answers, and where its list sits in the window. */
interface Area {
  source: CarrySource;
  x: number;
  y: number;
  /** The foot of the phone's own bar. */
  top: number;
  sectionId: string | undefined;
  /** Motion is off for this person. */
  still: boolean;
  /** Its page is on the screen. */
  awake: boolean;
}
let area: Area | null = null;
let run = 0;
/** A finger has the things. Kept here too: asking the UI thread would hold this one up. */
let carrying = false;
/** What is in hand came out of this target, which was held open: it goes back in there. */
let cameOutOf: { id: string; picture: DragBox } | null = null;

/** Everything back in its place, at once. */
function endSession(): void {
  stopShut();
  carrying = false;
  const stage = carryStage();
  stage.phase.value = CARRY_PHASE.rest;
  stage.over.value = null;
  stage.taking.value = null;
  // However it ends (the app left, motion is off, the page closed), the tab bar comes back.
  if (getSession()?.dock) stage.barAway.value = withSpring(0, DOCK_IN);
  clearStates();
  setSession(null);
  callLanded();
}

function putDockAway(): void {
  const session = getSession();
  if (!session?.dock) return;
  // Both set off here, on the UI thread: a busy page must not leave the dock standing over the tab bar.
  carryStage().dockAway.value = withSpring(1, DOCK_OUT);
  carryStage().barAway.value = withSpring(0, DOCK_IN);
  setSession({ ...session, dock: null });
}

/** The things are in, or back: the target shuts, the dock goes, then the layer leaves. */
function finishSession(back: boolean): void {
  const stage = carryStage();
  const session = getSession();
  stage.phase.value = CARRY_PHASE.rest;
  stage.taking.value = null;
  if (back) {
    stage.bump.value = CARRY_FLIGHT_BACK.from;
    stage.bump.value = withSpring(1, BUMP);
    setRowStates(session?.items.map((f) => f.key) ?? [], 'back');
  }
  // The new count rolls up as the target shuts.
  setTargetStates([...(session?.page.map((f) => f.id) ?? []), ...(cameOutOf ? [cameOutOf.id] : [])], 'near');
  putDockAway();
  callLanded();
  shutThen(endSession);
}

/** The things are in the tile. The strip is still on its way up. */
function finishInTile(): void {
  commit();
  callLanded();
  shutThen(endSession);
}

/** The UI thread says a way is done. By then a new hold may have begun: that one is not over. */
function wayDone(id: number | undefined, way: 'home' | 'in' | 'back' | 'inTile'): void {
  if (getSession()?.id !== id) return;
  if (way === 'home') endSession();
  else if (way === 'inTile') finishInTile();
  else finishSession(way === 'back');
}

/** The cards set off to where they were lifted: their rows, or the target that one came out of. */
function sendHome(): void {
  if (!cameOutOf) return void runOnUI(startHome)(carryStage());
  const { id, picture } = cameOutOf;
  setTargetStates([id], 'taking');
  runOnUI(startFlight)(carryStage(), `p:${id}`, openPicture(`p:${id}`, picture), 0);
}

/** Puts the things back where they were lifted: they go nowhere. */
function takeHome(): void {
  carrying = false;
  putStripAway();
  sendHome();
  putDockAway();
}

/** The page moved under the things in hand (a target came or went, the keyboard closed): the finger drops on what is there now, and a thing goes home to where its row is. */
function lookAgain(at: Area): void {
  const session = getSession();
  if (!carrying || !session || area !== at) return;
  const keys = session.items.map((f) => f.key);
  const { targets } = pageOf(at, keys);
  const { homes } = carryStage();
  const now = itemsOf(at, keys);
  homes.value = homes.value.map((was, i) => {
    const box = now.find((f) => f.key === session.items[i].key)?.box;
    return box ? poseOn(box) : was;
  });
  setTargetStates(targets.map((f) => f.id), 'near');
  setSession({ ...session, page: targets });
}

/** The target cards as places to drop on. */
const placesOf = (page: readonly PageTarget[]): DropPlace[] => page.map((f) => ({ id: `p:${f.id}`, ...f.card }));

function onScreen(box: DragBox): boolean {
  return box.y + box.h > 4 && box.y < Dimensions.get('window').height - 40;
}

const shift = (at: Area, box: DragBox): DragBox => ({ ...box, x: box.x + at.x, y: box.y + at.y });

/** The things of `keys`, in the window; the ones whose row is on the screen lead. */
function itemsOf(at: Area, keys: readonly string[]): CarriedItem[] {
  return keys.flatMap((key) => {
    const item = at.source.item(key);
    if (!item) return [];
    const box = item.box && shift(at, item.box);
    return [{ ...item, box: box && onScreen(box) ? box : null }];
  });
}

function pageOf(at: Area, keys?: string[]): { targets: PageTarget[]; around: DragBox | null } {
  const { targets, around } = at.source.page(keys);
  return {
    targets: targets.map((f) => ({ id: f.id, card: shift(at, f.card), picture: shift(at, f.picture) })).filter((f) => onScreen(f.card)),
    around: around && shift(at, around),
  };
}

function begin(at: Area, items: CarriedItem[], dock: CarryDock | null, page: PageTarget[], strip: CarrySession<CarryTile>['strip'] = null): void {
  if (getSession()) endSession();
  cameOutOf = null;
  const stage = carryStage();
  const lead = items.find((f) => f.box)?.box ?? { x: 0, y: 0, w: 0, h: 0 };
  const homes = items.slice(0, CARRY_HAND.shown).map((f) => poseOn(f.box ?? lead));
  setCarryStage(stage, homes);
  setTargetStates(page.map((f) => f.id), 'near');
  setSession({ id: ++run, items, dock, page, strip, sectionId: at.sectionId });
}

/** The target pictures on the page as places to fly to. */
const picturesOf = (page: readonly PageTarget[]): DropPlace[] => page.map((f) => openPicture(`p:${f.id}`, f.picture));

/**
 * A move that no finger made: from a menu, the select bar, or the Assistant.
 * The things lift off their rows and fly to the target's card. Null when the
 * page cannot show it (the row or the target is off the screen, or motion is
 * still); the caller then moves them its own way.
 */
export function flyInto(keys: readonly string[], targetId: string): Promise<void> | null {
  if (!area?.awake || area.still || getSession()) return null;
  const items = itemsOf(area, keys).filter((f) => f.box);
  const { targets } = pageOf(area);
  const to = targets.find((f) => f.id === targetId);
  if (items.length === 0 || !to) return null;
  begin(area, items, null, targets);
  setRowStates(keys, 'gone');
  setTargetStates([targetId], 'taking');
  const landed = untilLanded();
  runOnUI(startFlight)(carryStage(), `p:${targetId}`, openPicture(`p:${targetId}`, to.picture), SEND_LIFT_MS);
  return landed;
}

/** Resolves once `flyInto` can show the next items. */
export const carryRest = carryStore.untilRest;

/** Undo: once the rows are back in the list, their things come out of the target again. */
export function flyBackOut(keys: readonly string[], targetId: string): void {
  if (!area?.awake || area.still) return;
  if (getSession()) endSession();
  setRowStates(keys, 'out');
  setTargetStates([targetId], 'taking');
  const at = area;
  // The list lays the rows out first; their places are not known before.
  const go = (tries: number) => {
    const items = itemsOf(at, keys).filter((f) => f.box);
    if (items.length === 0 && tries > 1) {
      setTimeout(() => go(tries - 1), LAID_OUT_MS);
      return;
    }
    const page = pageOf(at).targets;
    const from = page.find((f) => f.id === targetId);
    if (!from || items.length === 0) {
      endSession();
      return;
    }
    begin(at, items, null, page);
    setRowStates(items.map((f) => f.key), 'out');
    setTargetStates([targetId], 'taking');
    runOnUI(startBack)(carryStage(), `p:${targetId}`, openPicture(`p:${targetId}`, from.picture));
  };
  setTimeout(() => go(4), LAID_OUT_MS);
}

// ── In the hand ─────────────────────────────────────────────────────────────

/** Picks up the thing or target of `key`, with every ticked one. `from` is the open target it was lying in, and where. */
function carry(at: Area, key: string, from?: { id: string; picture: DragBox; box: DragBox }): void {
  area = at;
  const { source, still, top } = at;
  const stage = carryStage();
  const own = itemsOf(at, source.held(key));
  const items = own.map((f) => (from && f.key === key ? { ...f, box: from.box } : f));
  if (items.length === 0) return;
  const keys = items.map((f) => f.key);
  const { targets, around } = pageOf(at, keys);
  const { width, height } = Dimensions.get('window');
  const dock = targets.length > 0 && targetsSeen(around, height) ? null : source.dock(keys);
  // The dock comes up where the keyboard is.
  if (dock) Keyboard.dismiss();
  begin(at, items, dock, targets, dropStrip(source.tiles(keys), { left: 0, width, top }));
  if (from && items.length === 1) cameOutOf = from;
  // With other ticked things in the hand, each goes to its own row, or to where the target is.
  else if (from) stage.homes.value = own.slice(0, CARRY_HAND.shown).map((f) => poseOn(f.box ?? from.picture));
  setRowStates(keys, 'gone');
  if (dock) stage.barAway.value = withSpring(1, TABS_OUT);
  stage.lift.value = 0;
  stage.lift.value = still ? 1 : withSpring(1, LIFT);
  stage.phase.value = CARRY_PHASE.carry;
  carrying = true;
}

/** The finger lets go of what it carries. False when that was over nothing, so it goes home. */
function drop({ source, still }: Area, under: string | null, x: number, y: number, dropped: boolean): boolean {
  const session = getSession();
  if (!session) return false;
  const stage = carryStage();
  const keys = session.items.map((f) => f.key);
  const over = under ?? quickDropAt({ x, y }, { page: placesOf(session.page), docked: !!session.dock, mouse: false }, Dimensions.get('window').height);
  const tileId = dropped ? dropTileOf(over) : null;
  const place = session.strip?.places.find((p) => p.id === over);
  if (tileId && place) {
    carrying = false;
    putStripAway();
    const home = untilLanded();
    if (still) endSession();
    else if (session.strip?.tiles.find((t) => t.id === tileId)?.end === 'tile') runOnUI(startIntoTile)(stage, place);
    else sendHome();
    putDockAway();
    source.onTile(keys, tileId, home);
    return true;
  }
  if (dropped && over) {
    const id = over.slice(2);
    carrying = false;
    putStripAway();
    setTargetStates([id], 'taking');
    const landed = untilLanded();
    if (still) endSession();
    else runOnUI(flyTo)(stage, over, picturesOf(session.page), session.dock?.targets.map((f) => f.id) ?? [], session.dock?.inner ?? false);
    source.onDrop(keys, id, landed);
    return true;
  }
  takeHome();
  return false;
}

// ── A target that is held open ──────────────────────────────────────────────

function closeInside(at: Area | null, how: 'back' | 'taken' = 'back', out?: string): boolean {
  peekStage().open.value = null;
  peekStage().under.value = null;
  return lookInside.close(at?.still ? 'now' : how, out);
}

const keyOfCard = (card: number | null): string | undefined => (card === null ? undefined : lookInside.session()?.items[card]?.key);

/** Opens one of the things in the open target. Not twice, for two quick taps. */
function openFromInside(at: Area, key: string): void {
  if (!closeInside(at)) return;
  haptics.select();
  at.source.onOpen(key);
}

/** Takes a card out of the fan, or the target itself, into the hand. */
function takeFromInside(at: Area, part: number | 'target'): void {
  const session = lookInside.session();
  if (!session || session.away) return;
  const { target, picture, fan } = session;
  const key = part === 'target' ? session.key : session.items[part]?.key;
  if (!key || !at.source.item(key)) return;
  haptics.select();
  if (part === 'target') {
    closeInside(at, 'taken');
    carry(at, key);
    return;
  }
  const { width: w, height: h } = LOOK_INSIDE.card;
  const { x, y } = fan.to[part];
  closeInside(at, 'back', key);
  carry(at, key, { id: target.id, picture, box: { x: x - w / 2, y: y - h / 2, w, h } });
}

/** Takes the touches while an open target waits. The view stays until its finger lifts, also with the fan long gone: the gesture lives on it. */
function InsideHand() {
  const session = lookInside.useSession();
  const [down, setDown] = React.useState(false);
  return session?.waits || down ? <InsideTouch session={session} onDown={setDown} /> : null;
}

function InsideTouch({ session, onDown }: { session: LookInsideSession | null; onDown: (down: boolean) => void }) {
  const [stage] = React.useState(carryStage);
  const [{ open, under }] = React.useState(peekStage);
  const fn = useStableFns();
  /** What the finger landed on, until it is taken. */
  const part = useSharedValue<ReturnType<typeof peekPartAt>>(null);
  const start = useSharedValue({ x: 0, y: 0 });
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  // The newest listener is asked first. The page may add its own again as it draws, and the session changes then.
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => closeInside(area));
    return () => sub.remove();
  }, [session]);
  const take = fn('take', (on: number | 'target') => {
    clearTimeout(timer.current);
    if (area && !carrying) takeFromInside(area, on);
  });
  const press = fn('press', (on: ReturnType<typeof peekPartAt>) => {
    clearTimeout(timer.current);
    // A second quick tap, when the first one has closed it: this view is on its way out.
    if (!lookInside.session()?.waits) return;
    onDown(true);
    if (on !== null) timer.current = setTimeout(take, HOLD_MS, on);
  });
  const lift = fn('lift', (on: ReturnType<typeof peekPartAt>, moved: number, place: string | null, x: number, y: number, dropped: boolean) => {
    clearTimeout(timer.current);
    onDown(false);
    if (!area) return;
    // Held and let go in place: the card lies over other targets there, and is not meant for them.
    if (carrying) drop(area, place, x, y, dropped && moved > LOOK_INSIDE.slidePx);
    else if (!dropped) return;
    else if (on === null) closeInside(area);
    else if (moved > LOOK_INSIDE.slidePx) return;
    else if (on !== 'target') {
      const key = keyOfCard(on);
      if (key) openFromInside(area, key);
    } else {
      const key = lookInside.session()?.key;
      if (closeInside(area, 'taken') && key) area.source.onOpen(key);
    }
  });
  const touch = React.useMemo(() => {
    const up = (dropped: boolean) => () => {
      'worklet';
      under.value = null;
      runOnJS(lift)(part.value, stage.moved.value, stage.over.value, stage.x.value, stage.y.value, dropped);
    };
    return Gesture.Pan()
      .manualActivation(true)
      .maxPointers(1)
      .onTouchesDown((e) => {
        'worklet';
        const at = e.allTouches[0];
        if (!at || e.numberOfTouches > 1) return;
        stage.x.value = at.absoluteX;
        stage.y.value = at.absoluteY;
        stage.lastX.value = at.absoluteX;
        stage.moved.value = 0;
        start.value = { x: at.absoluteX, y: at.absoluteY };
        const on = open.value && peekPartAt(open.value.to, open.value.card, at.absoluteX, at.absoluteY);
        part.value = on;
        under.value = typeof on === 'number' ? on : null;
        runOnJS(press)(on);
      })
      .onTouchesMove((e) => {
        'worklet';
        const at = e.allTouches[0];
        if (!at) return;
        const before = stage.moved.value;
        stage.x.value = at.absoluteX;
        stage.y.value = at.absoluteY;
        stage.moved.value = Math.max(before, Math.hypot(at.absoluteX - start.value.x, at.absoluteY - start.value.y));
        if (part.value !== null && before <= LOOK_INSIDE.slidePx && stage.moved.value > LOOK_INSIDE.slidePx) runOnJS(take)(part.value);
      })
      .onTouchesUp(up(true))
      .onTouchesCancelled(up(false));
  }, [stage, open, under, part, start, take, press, lift]);
  return (
    <GestureDetector gesture={touch}>
      <View collapsable={false} style={FILL} />
    </GestureDetector>
  );
}

// ── The area ────────────────────────────────────────────────────────────────

type Held = NonNullable<ReturnType<CarrySource['at']>>;
/** The row that trembles under a finger: a thing's, or a target's card. */
const heldKey = (at: Held): string | null => ('item' in at ? at.item : 'target' in at ? at.key : null);

type MovingStyle = React.ComponentProps<typeof Animated.View>['style'];
const HeldRowStyle = React.createContext<MovingStyle>(null);

/** A list whose items can be held and carried. One gesture for all its rows. */
export function CarryArea({ source, children }: { source: CarrySource; children: React.ReactNode }) {
  const { head } = source;
  const [stage] = React.useState(carryStage);
  const fn = useStableFns();
  const sectionId = useSectionId() ?? undefined;
  const still = useStillMotion();
  const awake = useLoopsAwake();
  const { top } = useSafeAreaInsets();
  /** The foot of the page's folded bar, which lies over the list once it scrolls (PageHead). */
  const headBar = top + PAGE_HEAD.barPx;
  const box = React.useRef<View>(null);
  const [here] = React.useState((): Area => ({ source, x: 0, y: 0, top, sectionId, still, awake }));
  Object.assign(here, { source, top, sectionId, still, awake });
  React.useEffect(() => {
    if (!carrying) return undefined;
    // The list lays its rows out first.
    const later = setTimeout(() => lookAgain(here), LAID_OUT_MS);
    return () => clearTimeout(later);
  }, [here, source]);
  React.useEffect(() => {
    const session = lookInside.session();
    if (area !== here || !session?.waits) return;
    // The page went on to a list without this target, or only drew itself again.
    if (source.look(session.target.id)) lookInside.wait();
    else lookInside.close('now');
  }, [here, source]);
  // The page that is on the screen has it: the tabs keep their pages mounted, so the one opened last is not always the one in sight.
  React.useEffect(() => {
    if (awake) area = here;
    // The page or the app went away with a target held open.
    else if (area === here) lookInside.close('now');
  }, [awake, here]);
  React.useEffect(() => {
    return () => {
      if (area !== here) return;
      if (getSession()) endSession();
      lookInside.close('now');
      area = null;
    };
  }, [here]);

  const [{ open, under }] = React.useState(peekStage);
  const on = React.useRef<Held | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  React.useEffect(() => stopTimer, []);

  // The finger has rested a moment: find what it is on, so a row trembles.
  const rest = fn('rest', (x: number, y: number, handlerTag: number) => {
    stopTimer();
    // The page stands still under a resting finger, so this is where it is. (While it slides in, its layout says nothing.)
    box.current?.measureInWindow((left, top) => {
      here.x = left;
      here.y = top;
    });
    on.current = null;
    const look = (last: boolean) => {
      timer.current = null;
      on.current = source.at(x - here.x, y - here.y);
      if (on.current) {
        const key = heldKey(on.current);
        if (key) setRowStates([key], 'held');
      } else if (last) runOnUI(letPass)(handlerTag);
      // A page that is still sliding in has its rows a moment later.
      else timer.current = setTimeout(look, LAST_LOOK_MS - TREMBLE_AT_MS, true);
    };
    timer.current = setTimeout(look, TREMBLE_AT_MS - 40, false);
  });
  const lift = fn('lift', (x: number, y: number) => {
    stopTimer();
    const at = (on.current ??= source.at(x - here.x, y - here.y));
    if (!at) return;
    haptics.commit();
    if ('hold' in at) at.hold();
    else if ('item' in at) carry(here, at.item);
    else {
      const inside = source.look(at.target);
      if (!inside) return;
      const picture = shift(here, inside.picture);
      const card = shift(here, inside.card);
      const fan = peekFan(picture, Math.max(1, inside.items.length), { width: Dimensions.get('window').width, top });
      area = here;
      setRowStates([at.key], null);
      lookInside.open({ target: inside.target, key: at.key, picture, card, items: inside.items, line: inside.line, fan });
      under.value = null;
      // The one card of an empty target opens nothing.
      open.value = { to: inside.items.length > 0 ? fan.to : [], card };
    }
  });
  const letGo = fn('letGo', (under: string | null, x: number, y: number, moved: number, dropped: boolean, card: number | null) => {
    stopTimer();
    const at = on.current;
    on.current = null;
    if (carrying) {
      if (!drop(here, under, x, y, dropped) && dropped && at && 'item' in at && moved < CARRY_HAND.stillPx) source.onMenu(at.item);
      return;
    }
    if (at && 'target' in at && lookInside.session()?.away === null) {
      const key = dropped ? keyOfCard(card) : undefined;
      if (key) openFromInside(here, key);
      else lookInside.wait();
      return;
    }
    const key = at && heldKey(at);
    if (key && !getSession()) setRowStates([key], null);
  });

  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(HOLD_MS)
        .maxPointers(1)
        .onTouchesDown((e, manager) => {
          'worklet';
          // Over the page's folded bar and the list's head (the search field, the filters) a hold is theirs.
          const top = measure(head);
          const touch = e.allTouches[0];
          if (touch && touch.absoluteY < Math.max(headBar, top ? top.pageY + top.height : 0)) manager.fail();
        })
        .onBegin((e) => {
          'worklet';
          stage.x.value = e.absoluteX;
          stage.y.value = e.absoluteY;
          stage.lastX.value = e.absoluteX;
          stage.moved.value = 0;
          open.value = null;
          stage.charge.value = 0;
          stage.charge.value = withDelay(TREMBLE_AT_MS, withTiming(1, { duration: HOLD_MS - TREMBLE_AT_MS, easing: Easing.linear }));
          runOnJS(rest)(e.absoluteX, e.absoluteY, e.handlerTag);
        })
        .onStart((e) => {
          'worklet';
          cancelAnimation(stage.charge);
          stage.charge.value = 0;
          stage.x.value = e.absoluteX;
          stage.y.value = e.absoluteY;
          runOnJS(lift)(e.absoluteX, e.absoluteY);
        })
        .onUpdate((e) => {
          'worklet';
          stage.x.value = e.absoluteX;
          stage.y.value = e.absoluteY;
          stage.moved.value = Math.max(stage.moved.value, Math.hypot(e.translationX, e.translationY));
          // A finger that rests is on the target's own card, also where the fan lies over it.
          if (!open.value || stage.moved.value <= LOOK_INSIDE.slidePx) return;
          const part = peekPartAt(open.value.to, open.value.card, e.absoluteX, e.absoluteY);
          const card = typeof part === 'number' ? part : null;
          if (card === under.value) return;
          under.value = card;
          if (card !== null) runOnJS(tick)();
        })
        .onFinalize((_e, ended) => {
          'worklet';
          cancelAnimation(stage.charge);
          stage.charge.value = 0;
          runOnJS(letGo)(stage.over.value, stage.x.value, stage.y.value, stage.moved.value, ended, under.value);
          under.value = null;
        }),
    [head, headBar, stage, open, under, rest, lift, letGo]
  );
  // The held row's own style lives here once, for whichever row is under the finger.
  const { charge, bump } = stage;
  const tremble = useAnimatedStyle(() => {
    return { transform: [{ translateX: holdTremble(charge.value) }, { scale: bump.value }] as const };
  });
  return (
    <GestureDetector gesture={pan}>
      <View
        ref={box}
        collapsable={false}
        style={{ flex: 1 }}
        onLayout={() => box.current?.measureInWindow((_x, y) => (here.y = y))}
      >
        <HeldRowStyle.Provider value={tremble}>{children}</HeldRowStyle.Provider>
      </View>
    </GestureDetector>
  );
}

const CARRIED = { opacity: CARRY_HAND.leftOpacity };
const OUT = { opacity: 0 };

/** How much of a thing's row shows, for a row that also moves its own opacity: a value that once moved wins over a plain style. */
export function carriedRowOpacity(style: MovingStyle): number {
  return style === CARRIED ? CARRIED.opacity : style === OUT ? OUT.opacity : 1;
}

/** What a thing's row or a target's card wears: it trembles while it is held, pales while it is carried and is empty until its thing is back. Put it last on the row's own moving view, so a row needs no view of its own for it. */
export function useCarriedRowStyle(id: string | undefined): MovingStyle {
  const state = useRowState(id ?? '');
  const held = React.useContext(HeldRowStyle);
  if (!state) return null;
  if (state === 'gone') return CARRIED;
  return state === 'out' ? OUT : held;
}

// ── The layer over the app ──────────────────────────────────────────────────

/** The tab bar steps down out of the dock's way, and comes back. */
export function CarryAside({ children }: { children: React.ReactNode }) {
  const [{ barAway }] = React.useState(carryStage);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: barAway.value * CARRY_DOCK.tabsOutBy }] }));
  return <Animated.View style={[{ zIndex: 30 }, style]}>{children}</Animated.View>;
}

/** Draws the carried items, the dock and what a held target shows. Once, at the app's root, above everything but the toasts. */
export function CarryHost() {
  const session = useSession();
  return (
    <>
      <LookInside onOpen={(key) => area && openFromInside(area, key)} />
      <InsideHand />
      {session && (
        <SectionProvider sectionId={session.sectionId ?? null}>
          <DragLayer key={session.id} />
        </SectionProvider>
      )}
    </>
  );
}

function openInside(place: string): void {
  const session = getSession();
  // It was on its way as the things went home: they stay out of every target.
  const dock = carrying && session && area ? area.source.inside(place.slice(2), session.items.map((f) => f.key)) : null;
  if (!session || !dock || dock.key === session.dock?.key) return;
  haptics.select();
  const stage = carryStage();
  stage.rolled.value = 0;
  stage.grown.value = [];
  if (!session.dock) {
    Keyboard.dismiss();
    stage.barAway.value = withSpring(1, TABS_OUT);
  }
  setSession({ ...session, dock });
}

function DragLayer() {
  const session = useSession();
  const [stage] = React.useState(carryStage);
  const { bottom } = useSafeAreaInsets();
  const awake = useLoopsAwake();
  const { width, height } = Dimensions.get('window');
  React.useLayoutEffect(() => {
    stage.screen.value = { width, height, lift: bottom };
  }, [stage, width, height, bottom]);

  const id = session?.id;
  const dock = session?.dock ?? null;
  const page = session?.page;
  const strip = session?.strip?.places;
  // Back with items in hand puts them back, before it takes the page anywhere.
  // The newest listener is asked first, and the page may have added its own
  // again as it drew its targets, so this one is added again after it.
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!carrying) return false;
      takeHome();
      return true;
    });
    return () => sub.remove();
  }, [page]);
  React.useEffect(() => {
    let later: ReturnType<typeof setTimeout> | undefined;
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      later = setTimeout(() => area && lookAgain(area), LAID_OUT_MS);
    });
    return () => {
      clearTimeout(later);
      sub.remove();
    };
  }, []);

  const scene = React.useMemo(
    (): CarryScene => ({ page: placesOf(page ?? []), strip, dock: dock?.targets.map((f) => f.id) ?? null, inner: dock?.inner ?? false, mouse: false }),
    [page, strip, dock]
  );
  const frame = useFrameCallback((info) => {
    'worklet';
    const event = stageFrame(stage, scene, FLY_EASE, info.timeSincePreviousFrame ?? 16);
    if (event === null) return;
    const over = stage.over.value;
    if (event === 'over') {
      if (over !== null) runOnJS(tick)();
    } else if (event === 'rest') {
      if (over !== null) runOnJS(openInside)(over);
    } else if (event === 'home' || event === 'back' || event === 'inTile') runOnJS(wayDone)(id, event);
    else {
      stage.gulp.value = 0;
      stage.gulp.value = withTiming(1, { duration: CARRY_FLIGHT.dustMs, easing: Easing.linear });
      runOnJS(commit)();
      if (event === 'in') runOnJS(wayDone)(id, 'in');
    }
  }, awake);
  React.useEffect(() => {
    frame.setActive(awake);
    // The app went to the back with a thing in hand: it stays where it was.
    if (!awake) endSession();
  }, [awake, frame]);

  if (!session) return null;
  const shown = session.items.slice(0, CARRY_HAND.shown);
  return (
    <View pointerEvents="none" style={FILL} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <CarryDocks dock={dock} width={width} bottom={bottom} />
      {session.strip && <DropStrip spot={session.strip} />}
      <Dust />
      {shown.map((_, i) => {
        // The lead is drawn last, on top of the pile.
        const at = shown.length - 1 - i;
        return <CarryCard key={shown[at].key} index={at} item={shown[at]} count={at === 0 ? session.items.length : 1} />;
      })}
    </View>
  );
}

function CarryCard({ index, item, count }: { index: number; item: CarriedItem; count: number }) {
  // Each style names only the values it follows, so it runs only for those.
  const [{ poses, plans }] = React.useState(carryStage);
  const float = useFloatStyle(CARRY_CARD_CORNERS);
  const { width, height } = CARRY_HAND.card;
  const paper = CARRY_FLIGHT.paper;
  const place = useAnimatedStyle(() => {
    const pose = poses.value[index];
    if (!pose) return { opacity: 0 };
    return { opacity: pose.paper === GONE_IN ? 0 : (pose.fade ?? 1), transform: [{ translateX: pose.x }, { translateY: pose.y }, { rotate: `${pose.lean}deg` }] };
  }, [index]);
  const card = useAnimatedStyle(() => {
    const pose = poses.value[index];
    if (!pose) return {};
    const { card: look } = paperLook(Math.min(1, pose.paper));
    return { opacity: look.opacity, transform: [{ scaleX: pose.scale * look.x }, { scaleY: pose.scale * look.y }] };
  }, [index]);
  const sheet = useAnimatedStyle(() => {
    const pose = poses.value[index];
    const size = plans.value[index]?.size ?? 1;
    if (!pose) return { opacity: 0 };
    const { sheet: look } = paperLook(Math.min(1, pose.paper));
    return { opacity: look.opacity, transform: [{ scale: pose.scale * size * look.scale }] };
  }, [index]);
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }, place]}>
      <Animated.View className={float.className} style={[float.style, { position: 'absolute', left: -width / 2, top: -height / 2, width, height }, card]}>
        <CarryCardFace item={item} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: -paper.width / 2, top: -paper.height / 2 }, sheet]}>
        {item.sheet(paper)}
      </Animated.View>
      {count > 1 && <Badge count={count} />}
    </Animated.View>
  );
}

/** How many items are in hand. It goes as they set off. */
function Badge({ count }: { count: number }) {
  const [{ phase }] = React.useState(carryStage);
  const { pop, look } = useThemeMaterial();
  const { tints } = usePopPage();
  const at = useSharedValue(0);
  React.useEffect(() => {
    at.value = withSpring(1, BADGE);
  }, [at]);
  const style = useAnimatedStyle(() => ({ opacity: withTiming(phase.value === CARRY_PHASE.fly ? 0 : 1, { duration: 140, easing: Easing.out(Easing.quad) }), transform: [{ scale: at.value }] }));
  return (
    <Animated.View
      className={pop ? undefined : 'bg-primary'}
      style={[{ position: 'absolute', left: 98, top: -38, minWidth: 28, height: 28, borderRadius: 15, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }, pop ? { backgroundColor: tints.main, borderWidth: 2.5, borderColor: look.ink } : null, style]}
    >
      <Text className={pop ? 'font-bold' : 'font-bold text-primary-foreground'} style={{ fontSize: 13, fontVariant: ['tabular-nums'], ...(pop ? { color: look.ink } : null) }}>
        {count}
      </Text>
    </Animated.View>
  );
}

/** The ink that flies off the target as it swallows a thing. */
function Dust() {
  const [stage] = React.useState(carryStage);
  const { pop, look } = useThemeMaterial();
  if (!pop) return null;
  return (
    <>
      {CARRY_FLIGHT.dustAngles.map((angle) => (
        <DustTick key={angle} angle={angle} stage={stage} colour={look.line} />
      ))}
    </>
  );
}

function DustTick({ angle, stage, colour }: { angle: number; stage: CarryStage; colour: string }) {
  const { plans, gulp, landed } = stage;
  const style = useAnimatedStyle(() => {
    const plan = plans.value[0];
    const t = gulp.value;
    if (!plan || t >= 1 || landed.value === 0) return { opacity: 0 };
    const p = 1 - (1 - t) * (1 - t);
    const k = plan.size;
    // The target's foot: the paper's spot is 10 k above its top, and it is 62 / 76 as tall as it is wide.
    const w = k * 76 * (1 + CARRY_OPEN.grow);
    const y = plan.to.y + 10 * k + ((w * 62) / 76) * 0.96;
    return {
      opacity: 1 - p * p,
      transform: [{ translateX: plan.to.x }, { translateY: y }, { rotate: `${angle}deg` }, { translateX: CARRY_FLIGHT.dustFrom * k + CARRY_FLIGHT.dustBy * p }, { scaleX: 1 - 0.7 * p }],
    };
  }, [angle]);
  return <Animated.View style={[{ position: 'absolute', left: -7, top: -1.5, width: 14, height: 3, borderRadius: 2, backgroundColor: colour }, style]} />;
}
