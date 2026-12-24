// Moving a file into a folder by hand on the phone (HOUP-1129, HOUP-1130,
// Guy's picks drag A and fly A of Dec 23 2026). Hold a file and it lifts under
// the finger. Folders on the page open as it passes over them; when they are
// off the screen they rise from the bottom as a dock, the likely one first.
// Let go and the file turns to paper, flies in and the folder swallows it.
// Hold and let go in place and the row's menu opens. While a file is in hand,
// Share, Remind me, Just me and Bin come down at the top (HOUP-1136). Hold a
// folder and it shows what is inside (HOUP-1135); move and the folder itself
// is carried, into another one. The numbers and sums are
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
  FOLDER_CARRY,
  FOLDER_DOCK,
  FOLDER_FLIGHT,
  FOLDER_FLIGHT_BACK,
  FOLDER_HOLD,
  FOLDER_OPEN,
  FOLDER_PEEK,
  FOLDER_PHASE,
  IN_FOLDER,
  dropActionOf,
  dropStrip,
  flyTo,
  folderFrame,
  PAGE_HEAD,
  folderKey,
  folderPeek,
  foldersSeen,
  holdTremble,
  openPicture,
  paperLook,
  peekFan,
  poseOn,
  setFolderStage,
  springPhysics,
  startBack,
  startBin,
  startFlight,
  startHome,
  type CarryScene,
  type DropAction,
  quickDropAt,
  type DragBox,
  type DropPlace,
  type FolderDock,
  type FolderSession,
  type PageFolder,
  type PeekInside,
} from '@homeup/core';
import * as haptics from '../lib/haptics';
import { useStableFns } from '../lib/row-kit';
import { folderStage, folderStore, type CarriedFile, type FolderStage } from '../lib/folder-stage';
import { useLoopsAwake } from '../primitives/use-loop';
import { usePopPage } from '../theme/sketch';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { DropStrip } from './drop-strip';
import { DOCK_IN, DOCK_OUT, FileCardFace, FOLDER_CARD_CORNERS, FolderDocks, useFloatStyle } from './folder-dock';
import { FilePaper } from './folder-motion';
import { FolderPeek } from './folder-peek';
import { SectionProvider, useSectionId } from './section-glow';
import { Text } from './text';

export { type CarriedFile } from '../lib/folder-stage';

const { ms: HOLD_MS, trembleAtMs: TREMBLE_AT_MS } = FOLDER_HOLD;
/** With nothing under the finger by then, the touch is the page's. */
const LAST_LOOK_MS = 340;
const LIFT = { ...springPhysics(FOLDER_CARRY.lift.spring), velocity: FOLDER_CARRY.lift.velocity };
const BADGE = springPhysics(FOLDER_CARRY.badge);
const TABS_OUT = springPhysics(FOLDER_DOCK.tabsOut);
const BUMP = springPhysics(FOLDER_FLIGHT_BACK.bounce);
const FLY_EASE = Easing.bezierFn(...FOLDER_FLIGHT.bezier);
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
/** A card sent from a menu lifts this long before it flies. */
const SEND_LIFT_MS = 130;
/** How long the list gets to lay out rows that came back, and how often it is asked. */
const LAID_OUT_MS = 60;

// Taken out of their module here: a worklet copies what it names, and that would be the whole module.
const { tick, commit } = haptics;
const { callLanded, clearStates, putStripAway, shutThen, stopShut, untilLanded, session: folderSession, setFolderStates, setRowStates, setSession, useRowState, useSession: useFolderSession } = folderStore;

/** The list's gesture lets this touch go: there is nothing to hold under it, so the page's own presses and its scroll keep it. */
function letPass(handlerTag: number): void {
  'worklet';
  setGestureState(handlerTag, State.FAILED);
}

// ── The page's side ─────────────────────────────────────────────────────────

/** Where things are and what they do. Asked when a finger rests on the list, never while it scrolls. Points and boxes are in the list's own frame. */
export interface FolderDragSource {
  /** The part above the rows (the search field, the filters), whose holds are its own. */
  head: AnimatedRef<Animated.View>;
  /** What is under a point: a file's row to pick up, a folder's card to look inside, something else with a hold of its own (a pinned file), or nothing. */
  at: (x: number, y: number) => { file: string } | { folder: string } | { hold: () => void } | null;
  /** What a hold on this one picks up, the held one first: it alone, or every ticked file. A folder goes by core `folderKey`. */
  held: (key: string) => string[];
  /** A file or folder as its card shows it, with its row's or card's box while the list has drawn it. */
  file: (key: string) => CarriedFile | null;
  /** What a held folder shows, and where its picture is. */
  peek: (folderId: string) => (PeekInside & { picture: DragBox }) | null;
  /** The folder cards the list has drawn that can take these, and the box around all the cards. No keys: every card. */
  page: (keys?: string[]) => { folders: PageFolder[]; around: DragBox | null };
  /** The dock for these, or null when there is no folder to offer. */
  dock: (keys: string[]) => FolderDock | null;
  /** The dock of a folder that holds folders, or null. */
  inside: (folderId: string, keys: string[]) => FolderDock | null;
  /** Files, or a folder, let go over a folder. They are on their way in; put them there now. */
  onDrop: (keys: string[], folderId: string, landed: Promise<void>) => void;
  /** The places at the top for these files. */
  actions: (keys: string[]) => DropAction[];
  /** Files let go over one of those. `home` ends when their cards are back on their rows, or in the bin. */
  onAction: (keys: string[], action: DropAction, home: Promise<void>) => void;
  /** A hold that was let go in place: the row's menu. */
  onMenu: (key: string) => void;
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

/** Everything back in its place, at once. */
function endSession(): void {
  stopShut();
  carrying = false;
  const stage = folderStage();
  stage.phase.value = FOLDER_PHASE.rest;
  stage.over.value = null;
  stage.taking.value = null;
  // However it ends (the app left, motion is off, the page closed), the tab bar comes back.
  if (folderSession()?.dock) stage.barAway.value = withSpring(0, DOCK_IN);
  clearStates();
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
  stage.phase.value = FOLDER_PHASE.rest;
  stage.taking.value = null;
  if (back) {
    stage.bump.value = FOLDER_FLIGHT_BACK.from;
    stage.bump.value = withSpring(1, BUMP);
    setRowStates(session?.files.map((f) => f.key) ?? [], 'back');
  }
  // The new count rolls up as the folder shuts.
  setFolderStates(session?.page.map((f) => f.id) ?? [], 'near');
  putDockAway();
  callLanded();
  shutThen(endSession);
}

/** The files are in the bin. The strip is still on its way up. */
function finishBin(): void {
  commit();
  callLanded();
  shutThen(endSession);
}

/** The UI thread says a way is done. By then a new hold may have begun: that one is not over. */
function wayDone(id: number | undefined, way: 'home' | 'in' | 'back' | 'binned'): void {
  if (folderSession()?.id !== id) return;
  if (way === 'home') endSession();
  else if (way === 'binned') finishBin();
  else finishSession(way === 'back');
}

/** Puts the files back where they were lifted: they go nowhere. */
function takeHome(): void {
  carrying = false;
  putStripAway();
  runOnUI(startHome)(folderStage());
  putDockAway();
}

/** The page moved under the files in hand (a folder came or went, the keyboard closed): the finger drops on what is there now, and a file goes home to where its row is. */
function lookAgain(at: Area): void {
  const session = folderSession();
  if (!carrying || !session || area !== at) return;
  const keys = session.files.map((f) => f.key);
  const { folders } = pageOf(at, keys);
  const { homes } = folderStage();
  const now = filesOf(at, keys);
  homes.value = homes.value.map((was, i) => {
    const box = now.find((f) => f.key === session.files[i].key)?.box;
    return box ? poseOn(box) : was;
  });
  setFolderStates(folders.map((f) => f.id), 'near');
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

function pageOf(at: Area, keys?: string[]): { folders: PageFolder[]; around: DragBox | null } {
  const { folders, around } = at.source.page(keys);
  return {
    folders: folders.map((f) => ({ id: f.id, card: shift(at, f.card), picture: shift(at, f.picture) })).filter((f) => onScreen(f.card)),
    around: around && shift(at, around),
  };
}

function begin(at: Area, files: CarriedFile[], dock: FolderDock | null, page: PageFolder[], strip: FolderSession<CarriedFile>['strip'] = null): void {
  if (folderSession()) endSession();
  const stage = folderStage();
  const lead = files.find((f) => f.box)?.box ?? { x: 0, y: 0, w: 0, h: 0 };
  const homes = files.slice(0, FOLDER_CARRY.shown).map((f) => poseOn(f.box ?? lead));
  setFolderStage(stage, homes);
  setFolderStates(page.map((f) => f.id), 'near');
  setSession({ id: ++run, files, dock, page, strip, sectionId: at.sectionId });
}

/** The folder pictures on the page as places to fly to. */
const picturesOf = (page: readonly PageFolder[]): DropPlace[] => page.map((f) => openPicture(`p:${f.id}`, f.picture));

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
  setFolderStates([folderId], 'taking');
  const landed = untilLanded();
  runOnUI(startFlight)(folderStage(), `p:${folderId}`, openPicture(`p:${folderId}`, to.picture), SEND_LIFT_MS);
  return landed;
}

/** Resolves once `flyFiles` can show the next files. */
export const folderDragRest = folderStore.untilRest;

/** Undo: once the rows are back in the list, their files come out of the folder again. */
export function flyFilesBack(keys: readonly string[], folderId: string): void {
  if (!area?.awake || area.still) return;
  if (folderSession()) endSession();
  setRowStates(keys, 'out');
  setFolderStates([folderId], 'taking');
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
    setFolderStates([folderId], 'taking');
    runOnUI(startBack)(folderStage(), `p:${folderId}`, openPicture(`p:${folderId}`, from.picture));
  };
  setTimeout(() => go(4), LAID_OUT_MS);
}

// ── The area ────────────────────────────────────────────────────────────────

type Held = NonNullable<ReturnType<FolderDragSource['at']>>;
/** The row that trembles under a finger: a file's, or a folder's card. */
const heldKey = (at: Held): string | null => ('file' in at ? at.file : 'folder' in at ? folderKey(at.folder) : null);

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
  const { top } = useSafeAreaInsets();
  /** The foot of the page's folded bar, which lies over the list once it scrolls (PageHead). */
  const headBar = top + PAGE_HEAD.barPx;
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
      folderPeek.close('now');
      area = null;
    };
  }, [here]);

  const peeking = useSharedValue(false);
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
    else if ('file' in at) carry(at.file);
    else {
      const inside = source.peek(at.folder);
      if (!inside) return;
      const picture = shift(here, inside.picture);
      setRowStates([folderKey(at.folder)], null);
      folderPeek.open({ folder: { ...inside.folder, id: at.folder }, picture, files: inside.files, line: inside.line, fan: peekFan(picture, Math.max(1, inside.files.length), { width: Dimensions.get('window').width, top }) });
      peeking.value = true;
    }
  });
  // The finger moved on with a folder held open: the folder itself comes along.
  const pickUp = fn('pickUp', () => {
    const at = on.current;
    if (!at || !('folder' in at) || !source.file(folderKey(at.folder))) return;
    if (!folderPeek.close('taken')) return;
    haptics.select();
    carry(folderKey(at.folder));
  });
  const carry = (key: string) => {
    area = here;
    const files = filesOf(here, source.held(key));
    if (files.length === 0) return;
    const keys = files.map((f) => f.key);
    const { folders, around } = pageOf(here, keys);
    const { width, height } = Dimensions.get('window');
    const dock = folders.length > 0 && foldersSeen(around, height) ? null : source.dock(keys);
    // The dock comes up where the keyboard is.
    if (dock) Keyboard.dismiss();
    begin(here, files, dock, folders, dropStrip(source.actions(keys), { left: 0, width, top }));
    setRowStates(keys, 'gone');
    if (dock) stage.barAway.value = withSpring(1, TABS_OUT);
    stage.lift.value = 0;
    stage.lift.value = still ? 1 : withSpring(1, LIFT);
    stage.phase.value = FOLDER_PHASE.carry;
    carrying = true;
  };
  const letGo = fn('letGo', (under: string | null, x: number, y: number, moved: number, dropped: boolean) => {
    stopTimer();
    const at = on.current;
    on.current = null;
    const session = folderSession();
    folderPeek.close(still ? 'now' : 'back');
    if (!session) {
      const key = at && heldKey(at);
      if (key) setRowStates([key], null);
      return;
    }
    if (!carrying) return;
    const keys = session.files.map((f) => f.key);
    const over = under ?? quickDropAt({ x, y }, { page: placesOf(session.page), docked: !!session.dock, mouse: false }, Dimensions.get('window').height);
    const action = dropped ? dropActionOf(over) : null;
    const tile = session.strip?.places.find((p) => p.id === over);
    if (action && tile) {
      carrying = false;
      putStripAway();
      const home = untilLanded();
      if (still) endSession();
      else runOnUI(action === 'bin' ? startBin : startHome)(stage, tile);
      putDockAway();
      source.onAction(keys, action, home);
      return;
    }
    if (dropped && over) {
      const id = over.slice(2);
      carrying = false;
      putStripAway();
      setFolderStates([id], 'taking');
      const landed = untilLanded();
      if (still) endSession();
      else runOnUI(flyTo)(stage, over, picturesOf(session.page), session.dock?.folders.map((f) => f.id) ?? [], session.dock?.inner ?? false);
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
          peeking.value = false;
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
          if (peeking.value && stage.moved.value > FOLDER_PEEK.leavePx) {
            peeking.value = false;
            runOnJS(pickUp)();
          }
        })
        .onFinalize((_e, ended) => {
          'worklet';
          cancelAnimation(stage.charge);
          stage.charge.value = 0;
          peeking.value = false;
          runOnJS(letGo)(stage.over.value, stage.x.value, stage.y.value, stage.moved.value, ended);
        }),
    [head, headBar, stage, peeking, rest, lift, pickUp, letGo]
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

const CARRIED = { opacity: FOLDER_CARRY.leftOpacity };
const OUT = { opacity: 0 };

/** How much of a file's row shows, for a row that also moves its own opacity: a value that once moved wins over a plain style. */
export function folderRowOpacity(style: MovingStyle): number {
  return style === CARRIED ? CARRIED.opacity : style === OUT ? OUT.opacity : 1;
}

/** What a file's row or a folder's card wears: it trembles while it is held, pales while it is carried and is empty until its file is back. Put it last on the row's own moving view, so a row needs no view of its own for it. */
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

/** Draws the carried files, the dock and what a held folder shows. Once, at the app's root, above everything but the toasts. */
export function FolderDragHost() {
  const session = useFolderSession();
  return (
    <>
      <FolderPeek />
      {session && (
        <SectionProvider sectionId={session.sectionId ?? 'documents'}>
          <DragLayer key={session.id} />
        </SectionProvider>
      )}
    </>
  );
}

function openInside(place: string): void {
  const session = folderSession();
  // It was on its way as the files went home: they stay out of every folder.
  const dock = carrying && session && area ? area.source.inside(place.slice(2), session.files.map((f) => f.key)) : null;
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
  const strip = session?.strip?.places;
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
    (): CarryScene => ({ page: placesOf(page ?? []), strip, dock: dock?.folders.map((f) => f.id) ?? null, inner: dock?.inner ?? false, mouse: false }),
    [page, strip, dock]
  );
  const frame = useFrameCallback((info) => {
    'worklet';
    const event = folderFrame(stage, scene, FLY_EASE, info.timeSincePreviousFrame ?? 16);
    if (event === null) return;
    const over = stage.over.value;
    if (event === 'over') {
      if (over !== null) runOnJS(tick)();
    } else if (event === 'rest') {
      if (over !== null) runOnJS(openInside)(over);
    } else if (event === 'home' || event === 'back' || event === 'binned') runOnJS(wayDone)(id, event);
    else {
      stage.gulp.value = 0;
      stage.gulp.value = withTiming(1, { duration: FOLDER_FLIGHT.dustMs, easing: Easing.linear });
      runOnJS(commit)();
      if (event === 'in') runOnJS(wayDone)(id, 'in');
    }
  }, awake);
  React.useEffect(() => {
    frame.setActive(awake);
    // The app went to the back with a file in hand: it stays where it was.
    if (!awake) endSession();
  }, [awake, frame]);

  if (!session) return null;
  const shown = session.files.slice(0, FOLDER_CARRY.shown);
  return (
    <View pointerEvents="none" style={FILL} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <FolderDocks dock={dock} width={width} bottom={bottom} />
      {session.strip && <DropStrip spot={session.strip} />}
      <Dust />
      {shown.map((_, i) => {
        // The lead is drawn last, on top of the pile.
        const at = shown.length - 1 - i;
        return <CarryCard key={shown[at].key} index={at} file={shown[at]} count={at === 0 ? session.files.length : 1} />;
      })}
    </View>
  );
}

function CarryCard({ index, file, count }: { index: number; file: CarriedFile; count: number }) {
  // Each style names only the values it follows, so it runs only for those.
  const [{ poses, plans }] = React.useState(folderStage);
  const float = useFloatStyle(FOLDER_CARD_CORNERS);
  const { width, height } = FOLDER_CARRY.card;
  const paper = FOLDER_FLIGHT.paper;
  const place = useAnimatedStyle(() => {
    const pose = poses.value[index];
    if (!pose) return { opacity: 0 };
    return { opacity: pose.paper === IN_FOLDER ? 0 : (pose.fade ?? 1), transform: [{ translateX: pose.x }, { translateY: pose.y }, { rotate: `${pose.lean}deg` }] };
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
        <FileCardFace item={file} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: -paper.width / 2, top: -paper.height / 2 }, sheet]}>
        <FilePaper item={file} width={paper.width} height={paper.height} />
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
  const style = useAnimatedStyle(() => ({ opacity: withTiming(phase.value === FOLDER_PHASE.fly ? 0 : 1, { duration: 140, easing: Easing.out(Easing.quad) }), transform: [{ scale: at.value }] }));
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
