// Moving a file into a folder by hand on the phone (HOUP-1129, HOUP-1130,
// Guy's picks drag A and fly A of Dec 23 2026). Hold a file and it lifts under
// the finger. Folders on the page open as it passes over them; when they are
// off the screen they rise from the bottom as a dock, the likely one first.
// Let go and the file turns to paper, flies in and the folder swallows it.
// Hold and let go in place and the row's menu opens. The numbers and sums are
// core's folder-drag.ts, shared with the web.
//
// - `FolderDragArea` wraps a list. It owns one gesture for the whole list, so
//   a row costs nothing more, and it asks its `source` where things are only
//   when a finger rests.
// - `useFolderRowStyle` is what each row wears: it trembles, fades and hides with its file.
// - `FolderDragHost` sits once at the app's root and draws the carried cards
//   and the dock above everything. It draws nothing at rest.
// - `FolderDockAside` wraps the tab bar, which steps aside for the dock.
// - `flyFiles` and `flyFilesBack` play the same flight for a move from a menu
//   and for its Undo.
import * as React from 'react';
import { BackHandler, Dimensions, Keyboard, View, type ViewStyle } from 'react-native';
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
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  FOLDER_CARRY,
  FOLDER_DOCK,
  FOLDER_FLIGHT,
  FOLDER_FLIGHT_BACK,
  FOLDER_OPEN,
  FOLDER_REST_MS,
  PAGE_HEAD,
  carryStep,
  dockFit,
  dockNameShows,
  dockGrow,
  dockPlaces,
  dockRoll,
  dockRollMost,
  dropPlaceAt,
  flightAt,
  flightBackMs,
  foldersSeen,
  openedBox,
  paperLook,
  planFlight,
  springAt,
  springPhysics,
  trail,
  type DragBox,
  type DropPlace,
  type FlightPose,
  useStableState,
} from '@homeup/core';
import * as haptics from '../lib/haptics';
import { useStableFns } from '../lib/row-kit';
import {
  IN_FOLDER,
  PHASE,
  clearFolderStates,
  clearRowStates,
  folderSession,
  folderStage,
  setFolderState,
  setRowStates,
  setSession,
  useFolderSession,
  useRowState,
  type CarriedFile,
  type DockFolder,
  type FolderDock,
  type FolderStage,
  type PageFolder,
} from '../lib/folder-stage';
import { useLoopsAwake } from '../primitives/use-loop';
import { PopOffBlock } from '../theme/pop-ink';
import { usePopPage } from '../theme/sketch';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { FilePaper, FolderMotionPicture } from './folder-motion';
import { LeadingTile } from './leading-tile';
import { SectionProvider, useSectionId } from './section-glow';
import { useStickerStyle } from './sticker';
import { Text } from './text';

export { type CarriedFile, type DockFolder, type FolderDock, type PageFolder } from '../lib/folder-stage';

const HOLD_MS = 420;
const TREMBLE_AT_MS = 140;
/** With nothing under the finger by then, the touch is the page's. */
const LAST_LOOK_MS = 340;
const LIFT = { ...springPhysics(FOLDER_CARRY.lift.spring), velocity: FOLDER_CARRY.lift.velocity };
const BADGE = springPhysics(FOLDER_CARRY.badge);
const DOCK_IN = springPhysics(FOLDER_DOCK.in);
const DOCK_OUT = springPhysics(FOLDER_DOCK.out);
const DOCK_SWAP = springPhysics(FOLDER_DOCK.swap);
const TABS_OUT = springPhysics(FOLDER_DOCK.tabsOut);
const BUMP = springPhysics(FOLDER_FLIGHT_BACK.bounce);
const FLY_EASE = Easing.bezierFn(...FOLDER_FLIGHT.bezier);
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
/** A card sent from a menu lifts this long before it flies. */
const SEND_LIFT_MS = 130;
/** The home spring has settled by then. */
const HOME_MS = 700;
/** The folder shuts and its count rolls before the still drawing takes its place again. */
const SHUT_MS = 420;
/** How long the list gets to lay out rows that came back, and how often it is asked. */
const LAID_OUT_MS = 60;
/** The finger's point sits a little above its middle, where the eye puts it. */
const POINT_UP = 12;

// Taken out of their module here: a worklet copies what it names, and that would be the whole module.
const { tick, commit } = haptics;

/** The list's gesture lets this touch go: there is nothing to hold under it, so the page's own presses and its scroll keep it. */
function letPass(handlerTag: number): void {
  'worklet';
  setGestureState(handlerTag, State.FAILED);
}

const poseOn = (box: DragBox): FlightPose => ({ x: box.x + box.w / 2, y: box.y + box.h / 2, scale: 1, lean: 0, paper: 0 });

// ── On the UI thread ────────────────────────────────────────────────────────
// Each worklet is declared above the ones that call it: the phone's compiler
// captures what a worklet reads at the line it is declared on.

/** Starts the way in from wherever the cards are now, `waitMs` from now. */
function startFlight(stage: FolderStage, place: string, box: DragBox, waitMs: number): void {
  'worklet';
  stage.over.value = null;
  stage.taking.value = place;
  stage.landed.value = 0;
  stage.plans.value = stage.poses.value.map((pose) => planFlight(pose, box));
  stage.clock.value = -waitMs;
  stage.phase.value = PHASE.fly;
}

function startHome(stage: FolderStage): void {
  'worklet';
  stage.from.value = stage.poses.value;
  stage.over.value = null;
  stage.clock.value = 0;
  stage.phase.value = PHASE.home;
}

/** The files let go over `place`: finds the picture they fly to. */
function flyTo(stage: FolderStage, place: string, page: PageFolder[], dock: string[], inner: boolean): void {
  'worklet';
  const id = place.slice(2);
  if (place[0] === 'd') {
    const at = dock.indexOf(id);
    const item = dockPlaces(dock, stage.screen.value, { rolled: stage.rolled.value, inner, lift: stage.screen.value.lift })[at];
    if (item) {
      // The icon as it is now, grown under the thumb from its foot.
      const m = stage.grown.value[at] ?? 0;
      const k = 1 + FOLDER_DOCK.grow.scale * m;
      const w = FOLDER_DOCK.item.folder;
      const foot = item.y + item.h - FOLDER_DOCK.grow.lift * m;
      startFlight(stage, place, { x: item.x + item.w / 2 - (w * k) / 2, y: foot - item.h * k, w: w * k, h: ((w * 62) / 76) * k }, 0);
      return;
    }
  }
  const folder = page.find((f) => f.id === id);
  if (folder) startFlight(stage, place, openedBox(folder.picture, FOLDER_OPEN.growCard), 0);
  else startHome(stage);
}

/** Undo: the cards start as paper at the folder and take the same way back. */
function startBack(stage: FolderStage, place: string, box: DragBox): void {
  'worklet';
  stage.plans.value = stage.homes.value.map((pose) => planFlight(pose, box));
  stage.poses.value = stage.plans.value.map((plan, i) => (plan ? flightAt(plan, 1) : stage.homes.value[i]));
  stage.landed.value = 0;
  stage.taking.value = place;
  stage.clock.value = 0;
  stage.phase.value = PHASE.back;
}

interface CarryScene {
  page: DropPlace[];
  dock: string[] | null;
  inner: boolean;
}

/** One frame of carrying: the cards trail the finger, the dock rolls and grows, and what is under the point opens. True when a rest on a folder is due. */
function carryFrame(stage: FolderStage, scene: CarryScene, dt: number): boolean {
  'worklet';
  const { page, dock, inner } = scene;
  const screen = stage.screen.value;
  const finger = { x: stage.x.value, y: stage.y.value };
  stage.speed.value = trail(stage.speed.value, (finger.x - stage.lastX.value) / Math.max(dt, 1), dt, FOLDER_CARRY.speedLagMs);
  stage.lastX.value = finger.x;
  const frame = { finger, speed: stage.speed.value, lift: stage.lift.value, mouse: false, docked: dock !== null, over: stage.over.value !== null, screen, dtMs: dt };
  stage.poses.value = stage.poses.value.map((pose, i) => ({ ...carryStep(pose, i, frame), paper: 0 }));
  let places: DropPlace[] | null = null;
  if (dock) {
    const roll = dockRoll(finger, screen, dt);
    if (roll !== 0) stage.rolled.value = Math.min(dockRollMost(dock.length, screen.width, inner), Math.max(0, stage.rolled.value + roll));
    places = dockPlaces(dock, screen, { rolled: stage.rolled.value, inner, lift: screen.lift });
    const grown = stage.grown.value;
    stage.grown.value = places.map((p, i) => {
      const next = trail(grown[i] ?? 0, dockGrow(p.x + p.w / 2, finger, screen.height), dt, FOLDER_DOCK.grow.lagMs);
      return next < 0.002 ? 0 : next;
    });
    for (const p of places) p.id = `d:${p.id}`;
  }
  const over = dropPlaceAt({ x: finger.x, y: finger.y - POINT_UP }, { dock: places, folders: page }, screen.height);
  if (over !== stage.over.value) {
    stage.over.value = over;
    stage.rested.value = 0;
    if (over !== null) runOnJS(tick)();
    return false;
  }
  if (over === null || stage.rested.value < 0) return false;
  stage.rested.value += dt;
  if (stage.rested.value < FOLDER_REST_MS) return false;
  stage.rested.value = -1;
  return true;
}

/** One frame of going home. True once every card is there. */
function homeFrame(stage: FolderStage): boolean {
  'worklet';
  const p = springAt(FOLDER_CARRY.home, stage.clock.value / 1000);
  const { value: from } = stage.from;
  stage.poses.value = stage.homes.value.map((to, i) => {
    const a = from[i] ?? to;
    return { x: a.x + (to.x - a.x) * p, y: a.y + (to.y - a.y) * p, scale: a.scale + (1 - a.scale) * p, lean: a.lean * (1 - p), paper: 0 };
  });
  return stage.clock.value >= HOME_MS;
}

/** One frame of the way in, each file `staggerMs` after the one before. True once the last one is in. */
function flyFrame(stage: FolderStage): boolean {
  'worklet';
  const plans = stage.plans.value;
  const drops = [...stage.drops.value];
  let landed = 0;
  stage.poses.value = stage.poses.value.map((pose, i) => {
    const plan = plans[i];
    const t = stage.clock.value - i * FOLDER_FLIGHT.staggerMs;
    if (!plan || t < 0) return pose;
    if (t < plan.ms) return flightAt(plan, FLY_EASE(t / plan.ms));
    drops[i] = Math.min(1, (t - plan.ms) / FOLDER_FLIGHT.dropMs);
    if (drops[i] === 1) landed += 1;
    return { ...flightAt(plan, 1), paper: IN_FOLDER };
  });
  stage.drops.value = drops;
  if (landed > stage.landed.value) {
    stage.landed.value = landed;
    stage.gulp.value = 0;
    stage.gulp.value = withTiming(1, { duration: FOLDER_FLIGHT.dustMs, easing: Easing.linear });
    runOnJS(commit)();
  }
  return landed === plans.length;
}

/** One frame of the way back out. True once the last one is on its row. */
function backFrame(stage: FolderStage): boolean {
  'worklet';
  let done = 0;
  stage.poses.value = stage.poses.value.map((pose, i) => {
    const plan = stage.plans.value[i];
    if (!plan) return pose;
    const t = stage.clock.value - i * FOLDER_FLIGHT.staggerMs;
    if (t < 0) return pose;
    const p = Math.min(1, t / flightBackMs(plan));
    if (p === 1) done += 1;
    return flightAt(plan, FLY_EASE(1 - p));
  });
  return done === stage.plans.value.length;
}

// ── The page's side ─────────────────────────────────────────────────────────

/** Where things are and what they do. Asked when a finger rests on the list, never while it scrolls. Points and boxes are in the list's own frame. */
export interface FolderDragSource {
  /** The part above the rows (the search field, the filters), whose holds are its own. */
  head: AnimatedRef<Animated.View>;
  /** What is under a point: a file's row, a folder's card, or nothing to hold. */
  at: (x: number, y: number) => { file: string } | { folder: string } | null;
  /** The files a hold on this one picks up, the held one first: it alone, or every ticked one. */
  held: (key: string) => string[];
  /** A file as its card shows it, with its row's box while the list has drawn it. */
  file: (key: string) => CarriedFile | null;
  /** The folder cards the list has drawn, and the box around all of them. */
  page: () => { folders: PageFolder[]; around: DragBox | null };
  /** The dock for these files, or null when there is no folder to offer. */
  dock: (keys: string[]) => FolderDock | null;
  /** The dock of a folder that holds folders, or null. */
  inside: (folderId: string) => FolderDock | null;
  /** Files let go over a folder. They are on their way in; put them there now. */
  onDrop: (keys: string[], folderId: string, landed: Promise<void>) => void;
  /** A hold that was let go in place: the row's menu. */
  onMenu: (key: string) => void;
  /** A hold on a folder card. */
  onFolder: (id: string) => void;
}

/** The area on the screen: its page's answers, and where its list sits in the window. */
interface Area {
  source: FolderDragSource;
  x: number;
  y: number;
  sectionId: string | undefined;
  /** Motion is off for this person. */
  still: boolean;
  /** Its page is on the screen. */
  awake: boolean;
}
let area: Area | null = null;
let run = 0;
/** A finger has the files. Kept here too: asking the UI thread would hold this one up. */
let carrying = false;
let landedCall: (() => void) | null = null;
let shutTimer: ReturnType<typeof setTimeout> | null = null;

function clearShut(): void {
  if (shutTimer) clearTimeout(shutTimer);
  shutTimer = null;
}

function callLanded(): void {
  const call = landedCall;
  landedCall = null;
  call?.();
}

/** Everything back in its place, at once. */
function endSession(): void {
  clearShut();
  carrying = false;
  const stage = folderStage();
  stage.phase.value = PHASE.rest;
  stage.over.value = null;
  stage.taking.value = null;
  // However it ends (the app left, motion is off, the page closed), the tab bar comes back.
  if (folderSession()?.dock) stage.barAway.value = withSpring(0, DOCK_IN);
  clearRowStates();
  clearFolderStates();
  setSession(null);
  callLanded();
}

function putDockAway(): void {
  const session = folderSession();
  if (!session?.dock) return;
  // Both set off here, on the UI thread: a busy page must not leave the dock standing over the tab bar.
  folderStage().dockAway.value = withSpring(1, DOCK_OUT);
  folderStage().barAway.value = withSpring(0, DOCK_IN);
  setSession({ ...session, dock: null });
}

/** The files are in, or back: the folder shuts, the dock goes, then the layer leaves. */
function finishSession(back: boolean): void {
  const stage = folderStage();
  const session = folderSession();
  stage.phase.value = PHASE.rest;
  stage.taking.value = null;
  if (back) {
    stage.bump.value = FOLDER_FLIGHT_BACK.from;
    stage.bump.value = withSpring(1, BUMP);
    setRowStates(session?.files.map((f) => f.key) ?? [], 'back');
  }
  // The new count rolls up as the folder shuts.
  for (const f of session?.page ?? []) setFolderState(f.id, 'near');
  putDockAway();
  callLanded();
  clearShut();
  shutTimer = setTimeout(endSession, SHUT_MS);
}

/** The UI thread says a way is done. By then a new hold may have begun: that one is not over. */
function phaseDone(id: number | undefined, phase: number): void {
  if (folderSession()?.id !== id) return;
  if (phase === PHASE.home) endSession();
  else finishSession(phase === PHASE.back);
}

/** Puts the files back where they were lifted: they go nowhere. */
function takeHome(): void {
  carrying = false;
  runOnUI(startHome)(folderStage());
  putDockAway();
}

/** The page moved under the files in hand (a folder came or went, the keyboard closed): the finger drops on what is there now, and a file goes home to where its row is. */
function lookAgain(at: Area): void {
  const session = folderSession();
  if (!carrying || !session || area !== at) return;
  const { folders } = pageOf(at);
  const { homes } = folderStage();
  const now = filesOf(at, session.files.map((f) => f.key));
  homes.value = homes.value.map((was, i) => {
    const box = now.find((f) => f.key === session.files[i].key)?.box;
    return box ? poseOn(box) : was;
  });
  for (const f of folders) setFolderState(f.id, 'near');
  setSession({ ...session, page: folders });
}

/** The folder cards as places to drop on. */
const placesOf = (page: readonly PageFolder[]): DropPlace[] => page.map((f) => ({ id: `p:${f.id}`, ...f.card }));

function onScreen(box: DragBox): boolean {
  return box.y + box.h > 4 && box.y < Dimensions.get('window').height - 40;
}

const shift = (at: Area, box: DragBox): DragBox => ({ ...box, x: box.x + at.x, y: box.y + at.y });

/** The files of `keys`, in the window; the ones whose row is on the screen lead. */
function filesOf(at: Area, keys: readonly string[]): CarriedFile[] {
  return keys.flatMap((key) => {
    const file = at.source.file(key);
    if (!file) return [];
    const box = file.box && shift(at, file.box);
    return [{ ...file, box: box && onScreen(box) ? box : null }];
  });
}

function pageOf(at: Area): { folders: PageFolder[]; around: DragBox | null } {
  const { folders, around } = at.source.page();
  return {
    folders: folders.map((f) => ({ id: f.id, card: shift(at, f.card), picture: shift(at, f.picture) })).filter((f) => onScreen(f.card)),
    around: around && shift(at, around),
  };
}

function begin(at: Area, files: CarriedFile[], dock: FolderDock | null, page: PageFolder[]): void {
  if (folderSession()) endSession();
  const stage = folderStage();
  const lead = files.find((f) => f.box)?.box ?? { x: 0, y: 0, w: 0, h: 0 };
  const homes = files.slice(0, FOLDER_CARRY.shown).map((f) => poseOn(f.box ?? lead));
  stage.homes.value = homes;
  stage.poses.value = homes;
  stage.drops.value = homes.map(() => 0);
  stage.plans.value = homes.map(() => null);
  stage.landed.value = 0;
  stage.gulp.value = 1;
  stage.clock.value = 0;
  stage.rested.value = 0;
  stage.rolled.value = 0;
  stage.grown.value = [];
  stage.speed.value = 0;
  stage.over.value = null;
  stage.taking.value = null;
  for (const f of page) setFolderState(f.id, 'near');
  setSession({ id: ++run, files, dock, page, sectionId: at.sectionId });
}

/** Resolves once every file is in, whatever ends the flight. */
const untilLanded = () => new Promise<void>((resolve) => (landedCall = resolve));

/**
 * A move that no finger made: from a menu, the select bar, or the Assistant.
 * The files lift off their rows and fly to the folder's card. Null when the
 * page cannot show it (the row or the folder is off the screen, or motion is
 * still); the caller then moves them its own way.
 */
export function flyFiles(keys: readonly string[], folderId: string): Promise<void> | null {
  if (!area?.awake || area.still || folderSession()) return null;
  const files = filesOf(area, keys).filter((f) => f.box);
  const { folders } = pageOf(area);
  const to = folders.find((f) => f.id === folderId);
  if (files.length === 0 || !to) return null;
  begin(area, files, null, folders);
  setRowStates(keys, 'gone');
  setFolderState(folderId, 'taking');
  const landed = untilLanded();
  runOnUI(startFlight)(folderStage(), `p:${folderId}`, openedBox(to.picture, FOLDER_OPEN.growCard), SEND_LIFT_MS);
  return landed;
}

/** Undo: once the rows are back in the list, their files come out of the folder again. */
export function flyFilesBack(keys: readonly string[], folderId: string): void {
  if (!area?.awake || area.still) return;
  if (folderSession()) endSession();
  setRowStates(keys, 'out');
  setFolderState(folderId, 'taking');
  const at = area;
  // The list lays the rows out first; their places are not known before.
  const go = (tries: number) => {
    const files = filesOf(at, keys).filter((f) => f.box);
    if (files.length === 0 && tries > 1) {
      setTimeout(() => go(tries - 1), LAID_OUT_MS);
      return;
    }
    const page = pageOf(at).folders;
    const from = page.find((f) => f.id === folderId);
    if (!from || files.length === 0) {
      endSession();
      return;
    }
    begin(at, files, null, page);
    setRowStates(files.map((f) => f.key), 'out');
    setFolderState(folderId, 'taking');
    runOnUI(startBack)(folderStage(), `p:${folderId}`, openedBox(from.picture, FOLDER_OPEN.growCard));
  };
  setTimeout(() => go(4), LAID_OUT_MS);
}

// ── The area ────────────────────────────────────────────────────────────────

type MovingStyle = React.ComponentProps<typeof Animated.View>['style'];
const HeldRowStyle = React.createContext<MovingStyle>(null);

/** A list whose files can be held and carried. One gesture for all its rows. */
export function FolderDragArea({ source, children }: { source: FolderDragSource; children: React.ReactNode }) {
  const { head } = source;
  const [stage] = React.useState(folderStage);
  const fn = useStableFns();
  const sectionId = useSectionId() ?? undefined;
  const still = useStillMotion();
  const awake = useLoopsAwake();
  /** The foot of the page's folded bar, which lies over the list once it scrolls (PageHead). */
  const headBar = useSafeAreaInsets().top + PAGE_HEAD.barPx;
  const box = React.useRef<View>(null);
  const [here] = React.useState((): Area => ({ source, x: 0, y: 0, sectionId, still, awake }));
  Object.assign(here, { source, sectionId, still, awake });
  React.useEffect(() => {
    if (!carrying) return undefined;
    // The list lays its rows out first.
    const later = setTimeout(() => lookAgain(here), LAID_OUT_MS);
    return () => clearTimeout(later);
  }, [here, source]);
  React.useEffect(() => {
    area = here;
    return () => {
      if (area !== here) return;
      if (folderSession()) endSession();
      area = null;
    };
  }, [here]);

  const on = React.useRef<{ file: string } | { folder: string } | null>(null);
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
        if ('file' in on.current) setRowStates([on.current.file], 'held');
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
    if ('folder' in at) {
      source.onFolder(at.folder);
      return;
    }
    area = here;
    const files = filesOf(here, source.held(at.file));
    if (files.length === 0) return;
    const { folders, around } = pageOf(here);
    const dock = foldersSeen(around, Dimensions.get('window').height) ? null : source.dock(files.map((f) => f.key));
    // The dock comes up where the keyboard is.
    if (dock) Keyboard.dismiss();
    begin(here, files, dock, folders);
    setRowStates(files.map((f) => f.key), 'gone');
    if (dock) stage.barAway.value = withSpring(1, TABS_OUT);
    stage.lift.value = 0;
    stage.lift.value = still ? 1 : withSpring(1, LIFT);
    stage.phase.value = PHASE.carry;
    carrying = true;
  });
  const letGo = fn('letGo', (under: string | null, x: number, y: number, moved: number, dropped: boolean) => {
    stopTimer();
    const at = on.current;
    on.current = null;
    const session = folderSession();
    if (!session) {
      if (at && 'file' in at) setRowStates([at.file], null);
      return;
    }
    if (!carrying) return;
    const keys = session.files.map((f) => f.key);
    // A quick finger can be gone before the first frame of its carry, on a busy phone: it dropped on the folder that is where it let go.
    const over = under ?? dropPlaceAt({ x, y: y - POINT_UP }, { dock: session.dock ? [] : null, folders: placesOf(session.page) }, Dimensions.get('window').height);
    if (dropped && over) {
      const id = over.slice(2);
      carrying = false;
      setFolderState(id, 'taking');
      const landed = untilLanded();
      if (still) endSession();
      else runOnUI(flyTo)(stage, over, session.page, session.dock?.folders.map((f) => f.id) ?? [], session.dock?.inner ?? false);
      source.onDrop(keys, id, landed);
      return;
    }
    takeHome();
    if (dropped && at && 'file' in at && moved < FOLDER_CARRY.stillPx) source.onMenu(at.file);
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
        })
        .onFinalize((_e, ended) => {
          'worklet';
          cancelAnimation(stage.charge);
          stage.charge.value = 0;
          runOnJS(letGo)(stage.over.value, stage.x.value, stage.y.value, stage.moved.value, ended);
        }),
    [head, headBar, stage, rest, lift, letGo]
  );
  // The held row's own style lives here once, for whichever row is under the finger.
  const { charge, bump } = stage;
  const tremble = useAnimatedStyle(() => {
    const a = charge.value;
    const x = Math.sin((TREMBLE_AT_MS + a * (HOLD_MS - TREMBLE_AT_MS)) / 14) * 1.6 * a;
    return { transform: [{ translateX: x }, { scale: bump.value }] as const };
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

const CARRIED = { opacity: FOLDER_CARRY.leftOpacity };
const OUT = { opacity: 0 };

/** How much of a file's row shows, for a row that also moves its own opacity: a value that once moved wins over a plain style. */
export function folderRowOpacity(style: MovingStyle): number {
  return style === CARRIED ? CARRIED.opacity : style === OUT ? OUT.opacity : 1;
}

/** What a file's row wears: it trembles while it is held, pales while its file is carried and is empty until its file is back. Put it last on the row's own moving view, so a row needs no view of its own for it. */
export function useFolderRowStyle(id: string | undefined): MovingStyle {
  const state = useRowState(id ?? '');
  const held = React.useContext(HeldRowStyle);
  if (!state) return null;
  if (state === 'gone') return CARRIED;
  return state === 'out' ? OUT : held;
}

// ── The layer over the app ──────────────────────────────────────────────────

/** The tab bar steps down out of the dock's way, and comes back. */
export function FolderDockAside({ children }: { children: React.ReactNode }) {
  const [{ barAway }] = React.useState(folderStage);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: barAway.value * FOLDER_DOCK.tabsOutBy }] }));
  return <Animated.View style={[{ zIndex: 30 }, style]}>{children}</Animated.View>;
}

/** Draws the carried files and the dock. Once, at the app's root, above everything but the toasts. */
export function FolderDragHost() {
  const session = useFolderSession();
  if (!session) return null;
  return (
    <SectionProvider sectionId={session.sectionId ?? 'documents'}>
      <DragLayer key={session.id} />
    </SectionProvider>
  );
}

function openInside(place: string): void {
  const session = folderSession();
  // It was on its way as the files went home: they stay out of every folder.
  const dock = carrying && session && area ? area.source.inside(place.slice(2)) : null;
  if (!session || !dock || dock.key === session.dock?.key) return;
  haptics.select();
  const stage = folderStage();
  stage.rolled.value = 0;
  stage.grown.value = [];
  if (!session.dock) {
    Keyboard.dismiss();
    stage.barAway.value = withSpring(1, TABS_OUT);
  }
  setSession({ ...session, dock });
}

function DragLayer() {
  const session = useFolderSession();
  const [stage] = React.useState(folderStage);
  const { bottom } = useSafeAreaInsets();
  const awake = useLoopsAwake();
  const { width, height } = Dimensions.get('window');
  React.useLayoutEffect(() => {
    stage.screen.value = { width, height, lift: bottom };
  }, [stage, width, height, bottom]);

  const id = session?.id;
  const dock = session?.dock ?? null;
  const page = session?.page;
  // Back with files in hand puts them back, before it takes the page anywhere.
  // The newest listener is asked first, and the page may have added its own
  // again as it drew its folders, so this one is added again after it.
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
    (): CarryScene => ({ page: placesOf(page ?? []), dock: dock?.folders.map((f) => f.id) ?? null, inner: dock?.inner ?? false }),
    [page, dock]
  );
  const frame = useFrameCallback((info) => {
    'worklet';
    const phase = stage.phase.value;
    if (phase === PHASE.rest || stage.screen.value.height === 0) return;
    const dt = Math.min(34, info.timeSincePreviousFrame ?? 16);
    stage.clock.value += dt;
    if (phase === PHASE.carry) {
      if (carryFrame(stage, scene, dt) && stage.over.value) runOnJS(openInside)(stage.over.value);
      return;
    }
    const done = phase === PHASE.home ? homeFrame(stage) : phase === PHASE.fly ? flyFrame(stage) : backFrame(stage);
    if (!done) return;
    // So the next frame does not end it twice.
    stage.phase.value = PHASE.rest;
    runOnJS(phaseDone)(id, phase);
  }, awake);
  React.useEffect(() => {
    frame.setActive(awake);
    // The app went to the back with a file in hand: it stays where it was.
    if (!awake) endSession();
  }, [awake, frame]);

  // A new set of folders slides in while the old one slides out.
  const [docks, setDocks] = useStableState<{ dock: FolderDock; out: 'swap' | 'away' | null }[]>(dock ? [{ dock, out: null }] : []);
  React.useEffect(() => {
    setDocks((was) => {
      const kept = was.map((d) => (d.dock.key === dock?.key ? d : { ...d, out: d.out ?? (dock ? ('swap' as const) : ('away' as const)) }));
      return dock && !was.some((d) => d.dock.key === dock.key) ? [...kept, { dock, out: null }] : kept;
    });
  }, [dock, setDocks]);

  if (!session) return null;
  const shown = session.files.slice(0, FOLDER_CARRY.shown);
  return (
    <View pointerEvents="none" style={FILL} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {docks.map((d) => (
        <Dock key={d.dock.key} dock={d.dock} out={d.out} width={width} bottom={bottom} />
      ))}
      <Dust />
      {shown.map((_, i) => {
        // The lead is drawn last, on top of the pile.
        const at = shown.length - 1 - i;
        return <CarryCard key={shown[at].key} index={at} file={shown[at]} count={at === 0 ? session.files.length : 1} />;
      })}
    </View>
  );
}

const CARD_CORNERS = { borderTopLeftRadius: 17, borderTopRightRadius: 19, borderBottomRightRadius: 16, borderBottomLeftRadius: 20 };
const DOCK_CORNERS = { borderTopLeftRadius: 24, borderTopRightRadius: 26, borderBottomRightRadius: 23, borderBottomLeftRadius: 27 };

/** A sticker that floats over the page, in the theme on screen. */
function useFloatStyle(shape: ViewStyle): { style: ViewStyle; className: string | undefined } {
  const { pop, look } = useThemeMaterial();
  const style = useStickerStyle({ fill: pop ? look.panel : undefined, tone: 'glow', drop: 'xl', line: pop ? undefined : 0, shape });
  return { style, className: pop ? undefined : 'border border-border bg-card' };
}

function CarryCard({ index, file, count }: { index: number; file: CarriedFile; count: number }) {
  // Each style names only the values it follows, so it runs only for those.
  const [{ poses, plans }] = React.useState(folderStage);
  const float = useFloatStyle(CARD_CORNERS);
  const { width, height } = FOLDER_CARRY.card;
  const paper = FOLDER_FLIGHT.paper;
  const place = useAnimatedStyle(() => {
    const pose = poses.value[index];
    if (!pose) return { opacity: 0 };
    return { opacity: pose.paper === IN_FOLDER ? 0 : 1, transform: [{ translateX: pose.x }, { translateY: pose.y }, { rotate: `${pose.lean}deg` }] };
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
      <Animated.View className={float.className} style={[float.style, { position: 'absolute', left: -width / 2, top: -height / 2, width, height, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 }, card]}>
        <PopOffBlock>
          <LeadingTile hue={file.hue} Icon={file.Icon} size="md" />
          <Text numberOfLines={1} className="min-w-0 flex-1 font-semibold text-foreground" style={{ fontSize: 14 }}>
            {file.title}
          </Text>
        </PopOffBlock>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: -paper.width / 2, top: -paper.height / 2 }, sheet]}>
        <FilePaper width={paper.width} height={paper.height} item={file} />
      </Animated.View>
      {count > 1 && <Badge count={count} />}
    </Animated.View>
  );
}

/** How many files are in hand. It goes as they set off. */
function Badge({ count }: { count: number }) {
  const [{ phase }] = React.useState(folderStage);
  const { pop, look } = useThemeMaterial();
  const { tints } = usePopPage();
  const at = useSharedValue(0);
  React.useEffect(() => {
    at.value = withSpring(1, BADGE);
  }, [at]);
  const style = useAnimatedStyle(() => ({ opacity: withTiming(phase.value === PHASE.fly ? 0 : 1, { duration: 140, easing: Easing.out(Easing.quad) }), transform: [{ scale: at.value }] }));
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

function Dock({ dock, out, width, bottom }: { dock: FolderDock; out: 'swap' | 'away' | null; width: number; bottom: number }) {
  const [{ rolled, dockAway }] = React.useState(folderStage);
  const float = useFloatStyle(DOCK_CORNERS);
  const { inset, height, hideBy, item, pad } = FOLDER_DOCK;
  const by = hideBy + bottom;
  const y = useSharedValue(by);
  React.useEffect(() => {
    // `putDockAway` has already sent it off.
    if (out === 'away') return;
    // A finger that let go as this dock was being drawn has sent it off too: that holds.
    if (!out && folderSession()?.dock?.key === dock.key) dockAway.value = 0;
    y.value = out ? withSpring(by, DOCK_SWAP) : withSpring(0, DOCK_IN);
  }, [y, out, by, dockAway, dock.key]);
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: y.value + dockAway.value * by }] }), [by]);
  const { many, gap } = dockFit(dock.folders.length, width, dock.inner);
  const names = useSharedValue<number[]>([]);
  const roll = useAnimatedStyle(() => ({ transform: [{ translateX: out ? 0 : -rolled.value }] }), [out]);
  const places = React.useMemo(
    () => dockPlaces(dock.folders.map((f) => f.id), { width, height: 0 }, { rolled: 0, inner: dock.inner, lift: 0 }),
    [dock, width]
  );
  // Icons grow out over the dock's top, but never past its sides.
  const over = 70;
  return (
    <Animated.View style={[{ position: 'absolute', left: inset.left, right: inset.right, bottom: inset.bottom + bottom, height }, rise]}>
      <View className={float.className} style={[float.style, FILL]} />
      <View style={{ position: 'absolute', left: 2, right: 2, top: -over, bottom: -4, overflow: many ? 'hidden' : 'visible' }}>
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: pad.under + 4, height: item.height }, roll]}>
          {dock.folders.map((folder, i) => (
            <DockIcon key={folder.id} folder={folder} index={i} x={places[i].x - inset.left - 2} best={folder.id === dock.bestId} still={out !== null} names={names} step={item.width + gap} />
          ))}
        </Animated.View>
      </View>
    </Animated.View>
  );
}

interface DockIconProps {
  folder: DockFolder;
  index: number;
  x: number;
  best: boolean;
  still: boolean;
  /** How wide each name in the dock is: each icon puts its own in. */
  names: SharedValue<number[]>;
  /** From one icon to the next. */
  step: number;
}

function DockIcon({ folder, index, x, best, still, names, step }: DockIconProps) {
  const [{ grown }] = React.useState(folderStage);
  const { pop, look } = useThemeMaterial();
  const { tints } = usePopPage();
  const { item, grow } = FOLDER_DOCK;
  const style = useAnimatedStyle(() => {
    const m = still ? 0 : (grown.value[index] ?? 0);
    return { zIndex: Math.round(m * 10), transform: [{ translateY: -grow.lift * m }, { scale: 1 + grow.scale * m }] };
  }, [index, still]);
  // While its dock slides out, the thumb's place is another dock's.
  const name = useAnimatedStyle(
    () => ({ opacity: withTiming(still || dockNameShows(index, grown.value, names.value, step) ? 1 : 0, { duration: 120 }) }),
    [index, still, step]
  );
  return (
    <Animated.View style={[{ position: 'absolute', left: x, top: 0, width: item.width, height: item.height, alignItems: 'center', transformOrigin: ['50%', item.height, 0] }, style]}>
      <FolderMotionPicture icon={folder.icon} colour={folder.colour} place={`d:${folder.id}`} size={item.folder} filled={folder.filled} grow={0} />
      <Animated.View
        onLayout={(e) => {
          const { width } = e.nativeEvent.layout;
          names.modify((all) => {
            'worklet';
            all[index] = width;
            return all;
          });
        }}
        className={best && !pop ? 'bg-primary' : undefined}
        style={[{ marginTop: 4, maxWidth: item.width + 4, borderRadius: 7 }, best ? { paddingHorizontal: 5 } : null, best && pop ? { backgroundColor: tints.main } : null, name]}
      >
        {/* The dock is one fixed size, and its names keep apart by it. */}
        <Text numberOfLines={1} maxFontSizeMultiplier={1} className={best && !pop ? 'font-semibold text-primary-foreground' : 'font-semibold text-foreground'} style={[{ fontSize: 10.5, lineHeight: 13 }, best && pop ? { color: look.ink } : null]}>
          {folder.name}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

/** The ink that flies off the folder as it swallows a file. */
function Dust() {
  const [stage] = React.useState(folderStage);
  const { pop, look } = useThemeMaterial();
  if (!pop) return null;
  return (
    <>
      {FOLDER_FLIGHT.dustAngles.map((angle) => (
        <DustTick key={angle} angle={angle} stage={stage} colour={look.line} />
      ))}
    </>
  );
}

function DustTick({ angle, stage, colour }: { angle: number; stage: FolderStage; colour: string }) {
  const { plans, gulp, landed } = stage;
  const style = useAnimatedStyle(() => {
    const plan = plans.value[0];
    const t = gulp.value;
    if (!plan || t >= 1 || landed.value === 0) return { opacity: 0 };
    const p = 1 - (1 - t) * (1 - t);
    const k = plan.size;
    // The folder's foot: the paper's spot is 10 k above its top, and it is 62 / 76 as tall as it is wide.
    const w = k * 76 * (1 + FOLDER_OPEN.grow);
    const y = plan.to.y + 10 * k + ((w * 62) / 76) * 0.96;
    return {
      opacity: 1 - p * p,
      transform: [{ translateX: plan.to.x }, { translateY: y }, { rotate: `${angle}deg` }, { translateX: FOLDER_FLIGHT.dustFrom * k + FOLDER_FLIGHT.dustBy * p }, { scaleX: 1 - 0.7 * p }],
    };
  }, [angle]);
  return <Animated.View style={[{ position: 'absolute', left: -7, top: -1.5, width: 14, height: 3, borderRadius: 2, backgroundColor: colour }, style]} />;
}
