"use client";

// Moving files into folders by hand on the web (HOUP-1131, HOUP-1130, Guy's
// picks web A and fly A of Dec 23 2026). Press a file and move: it lifts
// beside the mouse. Folders open as it passes over them, on the page and in
// the side list; rest on one in the list and it unfolds. Let go and the file
// turns to paper, flies in and the folder swallows it. A box drawn round
// files ticks them, shift and ctrl do too, and a ticked file carries them
// all. A folder goes into a folder the same way. While files are in hand,
// Share, Remind me, Just me and Bin come down at the top (HOUP-1136). A
// folder's card that is held shows what is inside (HOUP-1135, folder-peek.tsx). The numbers and sums are
// core's folder-drag.ts and folder-drag-frames.ts, shared with the phone.
//
// - `FolderDragArea` wraps a page. Rows, cards and folders only wear data
//   attributes (`dragItem`, `dropPlace`), so at rest a page has one press
//   listener and nothing more. Places are measured when a press becomes a drag.
// - The carried cards are drawn by one frame loop, which runs only while
//   something moves, and writes transforms and opacity straight to the
//   elements: React does not draw a frame of it.
// - `flyFiles` and `flyFilesBack` play the same flight for a move from a menu
//   and for its Undo.
// Phone twin: folder-drag.tsx in @homeup/ui.
import { startTransition, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  cubicBezierEase,
  dropActionOf,
  dropStrip,
  edgeScroll,
  FOLDER_CARRY,
  FOLDER_FLIGHT,
  FOLDER_FLIGHT_BACK,
  FOLDER_OPEN,
  FOLDER_PHASE,
  LIST_REFLOW,
  folderFrame,
  folderIdOfKey,
  folderPeek,
  flyTo,
  gulpAt,
  IN_FOLDER,
  openPicture,
  paperLook,
  poseOn,
  popSpring,
  setFolderStage,
  springAt,
  springCss,
  startBack,
  startBin,
  startFlight,
  startHome,
  type DragBox,
  type DragItems,
  type DropAction,
  quickDropAt,
  type DropPlace,
  type DropStripSpot,
} from "@homeup/core";
import { FileCardFace, FilePaper, FLOATING_CARD } from "@/components/ui/folder-motion";
import { FolderPeek, startHold } from "@/components/ui/folder-peek";
import { DropStrip } from "@/components/ui/drop-strip";
import { stickerAttrs } from "@/components/ui/sticker";
import { boxOf, drawn, folderStage as stage, folderStore, type CarriedItem } from "@/lib/folder-stage";
import { prefersStillMotion } from "@/lib/still-motion";

const { callLanded, clearStates, putStripAway, session: getSession, setFolderStates, setRowStates, setSession, shutThen, stopShut, untilLanded, useRowState, useSession } = folderStore;

/** What a page knows about its files and folders. Asked during a drag, never at rest. Keys are the list's own, a folder's is core `folderKey`; the top level is null. */
export interface FolderDragSource extends DragItems {
  /** The places at the top for these; none for a folder. */
  actions: (keys: string[]) => DropAction[];
  /** Files let go over one of those. `home` ends when their cards are back on their rows, or in the bin. */
  onAction: (keys: string[], action: DropAction, home: Promise<void>) => void;
  ticked: () => ReadonlySet<string>;
  /** The file that is open beside the list or over it; null for none. */
  open: () => string | null;
  /** The ticked files, exactly. */
  onTick: (keys: string[]) => void;
}

/** A row or card that can be dragged. */
export const dragItem = (key: string) => ({ "data-drag-item": key });
/** A place files can be dropped on: `p:` a folder's card, `t:` its row in the side list. `t:` alone is the top level. */
export const dropPlace = (kind: "p" | "t", folderId: string | null) => ({ "data-drop-place": `${kind}:${folderId ?? ""}` });
/** A folder's card that shows what is inside while it is held (HOUP-1135). */
export const peekFolder = (folderId: string) => ({ "data-peek": folderId });
/** A control that is itself what you drag (a folder's own button). Any other button or field inside keeps its press. */
export const DRAG_HANDLE = { "data-drag-handle": "" };
/** Empty space where a press and a move draw a box round files. */
export const LASSO_AREA = { "data-lasso-area": "" };

const CONTROLS = 'button, a, input, textarea, select, label, [contenteditable="true"], [role="menu"], [role="dialog"], [data-no-drag]';
/** A card sent from a menu lifts this long before it flies. */
const SEND_LIFT_MS = 130;
/** The side list unfolds and cards shift under the mouse for this long, so places are measured again. */
const UNFOLD_MS = 700;
const ROW_BACK = springCss(FOLDER_FLIGHT_BACK.bounce);
const flyEase = (p: number) => cubicBezierEase(...FOLDER_FLIGHT.bezier, p);
const idOf = (place: string) => place.slice(2) || null;

// ── The page on the screen ──────────────────────────────────────────────────

interface Area {
  root: HTMLElement;
  source: FolderDragSource;
}
let area: Area | null = null;
let run = 0;
const restListeners = new Set<(folderId: string) => void>();

const onScreen = (box: DragBox) => box.h > 0 && box.y + box.h > 4 && box.y < window.innerHeight - 4;
const itemsIn = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-drag-item]")];
const keyOf = (el: HTMLElement) => el.dataset.dragItem ?? "";

const scrolls = (el: HTMLElement) => /auto|scroll/.test(getComputedStyle(el).overflowY);

function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let at = el; at; at = at.parentElement) if (at.scrollHeight > at.clientHeight && scrolls(at)) return at;
  return null;
}

/** The part of the window the page scrolls in, under the app's own bar, also when the page is short. */
function pageScroller(root: HTMLElement): HTMLElement | null {
  let at = root.parentElement;
  while (at && !scrolls(at)) at = at.parentElement;
  return at;
}

/** Where the page is free from, under the app's own bar. */
const topOf = (at: Area): number => Math.max(0, pageScroller(at.root)?.getBoundingClientRect().top ?? 0);

/** What is left of a box inside the scrollers around it, or null when it is scrolled away. */
function seenBox(el: HTMLElement): DragBox | null {
  const box = boxOf(el);
  const scroller = scrollerOf(el.parentElement);
  const top = Math.max(0, scroller?.getBoundingClientRect().top ?? 0);
  const bottom = Math.min(window.innerHeight, scroller?.getBoundingClientRect().bottom ?? window.innerHeight);
  const y = Math.max(box.y, top);
  const h = Math.min(box.y + box.h, bottom) - y;
  return box.w > 0 && h > 0 ? { x: box.x, y, w: box.w, h } : null;
}

const placesIn = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-drop-place]")];
const placeOf = (el: HTMLElement) => el.dataset.dropPlace ?? "";

/** Where a place's paper goes: its folder's picture, once open. The top level has a small icon and no folder, so its paper is sized as for one. */
function pictureOn(root: HTMLElement, place: string): DropPlace | null {
  const el = placesIn(root).find((p) => placeOf(p) === place)?.querySelector("[data-folder-picture]");
  if (!el) return null;
  const box = boxOf(el);
  const w = Math.max(box.w, 32);
  const picture = { x: box.x + (box.w - w) / 2, y: box.y, w, h: Math.max(box.h, 26) };
  return box.w > 0 && onScreen(picture) ? openPicture(place, picture) : null;
}

/** A folder in view: its card first, then its row in the side list. */
const folderInView = (root: HTMLElement, folderId: string) => pictureOn(root, `p:${folderId}`) ?? pictureOn(root, `t:${folderId}`);

/** The place opens. Every other folder keeps its count until the files are in: the same folder in the side list, and the ones above it. */
function setTaking(at: Area, place: string): void {
  setFolderStates(placesIn(at.root).map(placeOf).filter((p) => p !== place), "waits");
  setFolderStates([place], "taking");
}

function carriedItems(at: Area, keys: readonly string[], pressed?: HTMLElement): CarriedItem[] {
  // A folder is in the side list and on the page; its card comes later, so that one is lifted.
  const rows = new Map(itemsIn(at.root).map((el) => [keyOf(el), el]));
  if (pressed) rows.set(keyOf(pressed), pressed);
  return keys.flatMap((key) => {
    const item = at.source.item(key);
    const el = rows.get(key);
    const box = el ? boxOf(el) : null;
    return item ? [{ ...item, box: box && onScreen(box) ? box : null } as CarriedItem] : [];
  });
}

// ── The run of one move ─────────────────────────────────────────────────────

/** Everything back in its place, at once. */
function endSession(): void {
  stopShut();
  stopLoop();
  stage.phase.value = FOLDER_PHASE.rest;
  stage.over.value = null;
  stage.taking.value = null;
  clearStates();
  setSession(null);
  callLanded();
}

function begin(at: Area, files: CarriedItem[], strip: DropStripSpot | null = null): void {
  if (getSession()) endSession();
  const lead = files.find((f) => f.box)?.box ?? { x: 0, y: 0, w: 0, h: 0 };
  setFolderStage(stage, files.slice(0, FOLDER_CARRY.shown).map((f) => poseOn(f.box ?? lead)));
  stage.screen.value = { width: window.innerWidth, height: window.innerHeight, lift: 0 };
  setSession({ id: ++run, files, dock: null, page: [], strip, sectionId: undefined });
  area = at;
}

/** The files are in, or back: the folder shuts, then the layer leaves. */
function finish(back: boolean): void {
  const place = stage.taking.value;
  stage.phase.value = FOLDER_PHASE.rest;
  stage.taking.value = null;
  const files = getSession()?.files ?? [];
  if (back) {
    setRowStates(files.map((f) => f.key), null);
    const rows = area ? itemsIn(area.root).filter((el) => files.some((f) => f.key === keyOf(el))) : [];
    for (const row of rows) row.animate?.({ opacity: [1, 1], scale: [String(FOLDER_FLIGHT_BACK.from), "1"] }, { duration: ROW_BACK.ms, easing: ROW_BACK.easing });
  }
  // The new counts roll up as the folder shuts.
  if (place) setFolderStates([place], "near");
  if (area) setFolderStates(placesIn(area.root).map(placeOf).filter((p) => p !== place), null);
  callLanded();
  shutThen(endSession);
}

/**
 * A move that no hand made: from a menu, the select bar, or the Assistant.
 * The files lift off their rows and fly to the folder. Null when the page
 * cannot show it (the row or the folder is out of view, or motion is still);
 * the caller then moves them its own way.
 */
export function flyFiles(keys: readonly string[], folderId: string): Promise<void> | null {
  const at = area;
  if (!at || getSession() || prefersStillMotion()) return null;
  const files = carriedItems(at, keys).filter((f) => f.box);
  const to = folderInView(at.root, folderId);
  if (files.length === 0 || !to) return null;
  begin(at, files);
  setRowStates(keys, "gone");
  setTaking(at, to.id);
  const landed = untilLanded();
  startFlight(stage, to.id, to, SEND_LIFT_MS);
  startLoop();
  return landed;
}

/** Resolves once `flyFiles` can show the next files. */
export const folderDragRest = folderStore.untilRest;

/** Undo: once the rows are back in the list, their files come out of the folder again. */
export function flyFilesBack(keys: readonly string[], folderId: string): void {
  const at = area;
  if (!at || prefersStillMotion()) return;
  if (getSession()) endSession();
  setRowStates(keys, "out");
  // The list draws the rows first; their places are not known before.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const files = carriedItems(at, keys).filter((f) => f.box);
      const from = folderInView(at.root, folderId);
      if (!from || files.length === 0) return endSession();
      begin(at, files);
      setRowStates(files.map((f) => f.key), "out");
      setTaking(at, from.id);
      startBack(stage, from.id, from);
      startLoop();
    })
  );
}

// ── The frame loop ──────────────────────────────────────────────────────────

let frame = 0;
let last = 0;
/** When the cards left the page, for the lift's spring. */
let liftedAt = 0;
let gulpFrom = 0;
/** The places in view, or null to measure them again. */
let places: DropPlace[] | null = null;
let measureUntil = 0;
/** The folder that swallowed the last file, whose gulp runs on after the flight. */
let takenBy: string | null = null;

function startLoop(): void {
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(onFrame);
}
function stopLoop(): void {
  cancelAnimationFrame(frame);
  frame = 0;
}

function measurePlaces(at: Area, keys: readonly string[]): DropPlace[] {
  return placesIn(at.root).flatMap((el) => {
    const id = placeOf(el);
    const box = seenBox(el);
    return box && at.source.canDrop(keys, idOf(id)) ? [{ id, ...box }] : [];
  });
}

let rolled = 0;
/** The page, or the side list, rolls while the card is near its top or bottom. */
function rollPage(at: Area, dt: number): void {
  // A card held over the strip is not asking for more of the page.
  if (dropActionOf(stage.over.value)) return;
  const { x, y } = { x: stage.x.value, y: stage.y.value };
  const side = [...at.root.querySelectorAll<HTMLElement>("[data-drag-scroll]")].find((el) => {
    const box = el.getBoundingClientRect();
    return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  });
  const scroller = side ? scrollerOf(side) : scrollerOf(at.root);
  if (!scroller) return;
  const box = scroller.getBoundingClientRect();
  const by = edgeScroll(y - box.top, box.height, dt);
  if (by === 0) return;
  const was = scroller.scrollTop;
  // A browser keeps whole pixels, so a slow roll adds up here first.
  rolled += by;
  const step = Math.trunc(rolled);
  if (step === 0) return;
  rolled -= step;
  scroller.scrollTop = was + step;
  if (scroller.scrollTop !== was) places = null;
}

function onFrame(now: number): void {
  frame = 0;
  const session = getSession();
  const at = area;
  if (!session || !at) return;
  const dt = now - last;
  last = now;
  if (stage.phase.value === FOLDER_PHASE.carry) {
    stage.lift.value = springAt(FOLDER_CARRY.lift.spring, (now - liftedAt) / 1000, FOLDER_CARRY.lift.velocity);
    rollPage(at, Math.min(34, dt));
    if (!places || now < measureUntil) places = measurePlaces(at, session.files.map((f) => f.key));
  }
  const was = stage.over.value;
  const event = folderFrame(stage, { page: places ?? [], strip: session.strip?.places, dock: null, inner: false, mouse: true }, flyEase, dt);
  if (event === "over") {
    if (was) setFolderStates([was], "near");
    if (stage.over.value) setFolderStates([stage.over.value], "open");
  } else if (event === "rest" && stage.over.value?.startsWith("t:")) {
    const id = idOf(stage.over.value);
    if (id) restListeners.forEach((listen) => listen(id));
    measureUntil = now + UNFOLD_MS;
  } else if (event === "landed" || event === "in") gulpFrom = now;
  if (gulpFrom) {
    stage.gulp.value = Math.min(1, (now - gulpFrom) / FOLDER_FLIGHT.dustMs);
    if (stage.gulp.value === 1) gulpFrom = 0;
  }
  draw(stage.taking.value ?? takenBy);
  if (stage.taking.value) takenBy = stage.taking.value;
  if (event === "home") return endSession();
  if (event === "binned") {
    // The strip is still on its way up.
    callLanded();
    shutThen(endSession);
  }
  if (event === "in" || event === "back") finish(event === "back");
  if (stage.phase.value !== FOLDER_PHASE.rest || gulpFrom) frame = requestAnimationFrame(onFrame);
}
const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const share = (n: number) => String(Math.round(n * 1000) / 1000);

/** Writes this frame to the elements. Only transforms and opacity, so the browser lays nothing out. */
function draw(taking: string | null): void {
  const { poses, plans, drops, gulp, landed } = stage;
  for (const [i, { place, card, sheet }] of drawn.cards) {
    const pose = poses.value[i];
    if (!pose) continue;
    place.style.opacity = pose.paper === IN_FOLDER ? "0" : share(pose.fade ?? 1);
    place.toggleAttribute("data-off", stage.phase.value === FOLDER_PHASE.fly);
    place.style.transform = `translate(${px(pose.x)},${px(pose.y)}) rotate(${share(pose.lean)}deg)`;
    const look = paperLook(Math.min(1, pose.paper));
    card.style.opacity = share(look.card.opacity);
    card.style.transform = `scale(${share(pose.scale * look.card.x)},${share(pose.scale * look.card.y)})`;
    sheet.style.opacity = share(look.sheet.opacity);
    sheet.style.transform = `scale(${share(pose.scale * (plans.value[i]?.size ?? 1) * look.sheet.scale)})`;
  }
  const picture = taking ? drawn.pictures.get(taking) : undefined;
  if (picture) {
    const g = gulpAt(gulp.value);
    picture.style.transform = gulp.value < 1 ? `scale(${share(g.x)},${share(g.y)})` : "";
    for (const paper of picture.querySelectorAll<HTMLElement>("[data-slot-paper]")) {
      const p = drops.value[Number(paper.dataset.slotPaper)] ?? 0;
      const { dropFrom, dropTo } = FOLDER_FLIGHT;
      paper.style.opacity = p > 0 && p < 1 ? "1" : "0";
      paper.style.transform = `translateY(${share(dropFrom + (dropTo - dropFrom) * p * p)}%)`;
    }
  }
  const plan = plans.value[0];
  for (const [angle, tick] of drawn.dust) {
    const t = gulp.value;
    if (!plan || t >= 1 || landed.value === 0) {
      tick.style.opacity = "0";
      continue;
    }
    const p = 1 - (1 - t) * (1 - t);
    const k = plan.size;
    // The folder's foot: the paper's spot is 10 k above its top, and it is 62 / 76 as tall as it is wide.
    const y = plan.to.y + 10 * k + ((k * 76 * (1 + FOLDER_OPEN.grow) * 62) / 76) * 0.96;
    tick.style.opacity = share(1 - p * p);
    tick.style.transform = `translate(${px(plan.to.x)},${px(y)}) rotate(${angle}deg) translateX(${px(FOLDER_FLIGHT.dustFrom * k + FOLDER_FLIGHT.dustBy * p)}) scaleX(${share(1 - 0.7 * p)})`;
  }
}

// ── The mouse ───────────────────────────────────────────────────────────────

interface Press {
  at: Area;
  x: number;
  y: number;
  /** What the mouse went down on: a row or card, or empty space. */
  item: HTMLElement | null;
  mode: "wait" | "carry" | "lasso";
  /** Drawing a box adds to what is ticked. */
  adds: boolean;
  end: () => void;
  /** Gives up: everything goes back, and no box stays on the screen. */
  stop: () => void;
}
let press: Press | null = null;
/** A drag ends in a click on whatever is under the mouse; that one is not meant. */
let swallow = false;
function swallowClick(ms: number): void {
  swallow = true;
  setTimeout(() => (swallow = false), ms);
}
/** A drag given up with the button still down: its click comes when the button goes up, however late. */
function swallowRelease(): void {
  swallow = true;
  const clear = () => {
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("keydown", key, true);
  };
  const up = () => {
    clear();
    swallowClick(0);
  };
  // The button went up outside the window: a new press is a click of its own.
  const down = () => {
    clear();
    swallow = false;
  };
  const key = (ev: KeyboardEvent) => {
    if (ev.key === "Enter" || ev.key === " ") down();
  };
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("keydown", key, true);
}
/** After a finger lifts, its click comes this late at most. */
const LATE_CLICK_MS = 80;

/** A press on a folder's card, by mouse or finger, that may become a hold. */
function startPeek(at: Area, e: React.PointerEvent): void {
  const target = e.target as HTMLElement;
  const card = at.root.contains(target) ? target.closest<HTMLElement>("[data-peek]") : null;
  const control = target.closest<HTMLElement>(CONTROLS);
  if (!card || (control && !control.hasAttribute("data-drag-handle"))) return;
  startHold(card, e, {
    open: () => {
      const id = card.dataset.peek ?? "";
      const inside = at.source.peek(id);
      const picture = card.querySelector("[data-folder-picture]");
      return inside && picture ? { folder: { ...inside.folder, id }, picture: boxOf(picture), files: inside.files, line: inside.line, top: topOf(at) } : null;
    },
    released: () => swallowClick(LATE_CLICK_MS),
  });
}

function lift(p: Press): void {
  if (!p.item) return;
  const { at } = p;
  const files = carriedItems(at, at.source.held(keyOf(p.item)), p.item);
  if (files.length === 0) return;
  // Held open, then moved: the folder itself comes along.
  folderPeek.close("taken");
  p.mode = "carry";
  const page = at.root.getBoundingClientRect();
  begin(at, files, dropStrip(at.source.actions(files.map((f) => f.key)), { left: page.left, width: page.width, top: topOf(at) }));
  setRowStates(files.map((f) => f.key), "gone");
  stage.lastX.value = p.x;
  liftedAt = performance.now();
  if (prefersStillMotion()) liftedAt -= 5000;
  places = null;
  stage.phase.value = FOLDER_PHASE.carry;
  startLoop();
}

function letGo(p: Press, dropped: boolean): void {
  const session = getSession();
  if (!session || stage.phase.value !== FOLDER_PHASE.carry) return;
  const under = () => quickDropAt({ x: stage.x.value, y: stage.y.value }, { page: places ?? measurePlaces(p.at, session.files.map((f) => f.key)), docked: false, mouse: true }, window.innerHeight);
  const place = dropped ? (stage.over.value ?? under()) : null;
  putStripAway();
  const action = dropActionOf(place);
  const tile = session.strip?.places.find((s) => s.id === place);
  if (action && tile) {
    setFolderStates([tile.id], "near");
    const home = untilLanded();
    if (prefersStillMotion()) endSession();
    else if (action === "bin") startBin(stage, tile);
    else startHome(stage);
    p.at.source.onAction(session.files.map((f) => f.key), action, home);
    return;
  }
  if (!place) {
    if (stage.over.value) setFolderStates([stage.over.value], "near");
    if (prefersStillMotion()) endSession();
    else startHome(stage);
    return;
  }
  const keys = session.files.map((f) => f.key);
  setTaking(p.at, place);
  const landed = untilLanded();
  const picture = pictureOn(p.at.root, place);
  if (!picture || prefersStillMotion()) endSession();
  else flyTo(stage, place, [picture], [], false);
  p.at.source.onDrop(keys, idOf(place), landed);
}

/** The box that a mouse draws round files. The rows under it are ticked as it touches them. */
function startLasso(p: Press): { move: (x: number, y: number) => void; end: () => void } {
  const scroller = scrollerOf(p.at.root);
  const from = scroller?.scrollTop ?? 0;
  const rows = itemsIn(p.at.root).filter((el) => folderIdOfKey(keyOf(el)) === null).map((el) => ({ key: keyOf(el), ...boxOf(el) }));
  const before = p.adds ? [...p.at.source.ticked()] : [];
  const box = document.createElement("div");
  box.className = "folder-lasso";
  document.body.append(box);
  let ticked = "";
  let waiting = 0;
  let to = { x: p.x, y: p.y };
  const paint = () => {
    waiting = 0;
    const gone = (scroller?.scrollTop ?? 0) - from;
    const y0 = p.y - gone;
    const x = Math.min(p.x, to.x);
    const y = Math.min(y0, to.y);
    const w = Math.abs(p.x - to.x);
    const h = Math.abs(y0 - to.y);
    box.style.transform = `translate(${px(x)},${px(y)})`;
    box.style.width = px(w);
    box.style.height = px(h);
    const touched = rows.filter((r) => !(r.x > x + w || r.x + r.w < x || r.y - gone > y + h || r.y - gone + r.h < y)).map((r) => r.key);
    const keys = [...new Set([...before, ...touched])];
    if (keys.join() === ticked) return;
    ticked = keys.join();
    // The box follows the mouse whatever the list costs to draw.
    startTransition(() => p.at.source.onTick(keys));
  };
  const again = () => (waiting ||= requestAnimationFrame(paint));
  scroller?.addEventListener("scroll", again, { passive: true });
  return {
    move: (x, y) => {
      to = { x, y };
      again();
    },
    end: () => {
      cancelAnimationFrame(waiting);
      scroller?.removeEventListener("scroll", again);
      box.remove();
    },
  };
}

function startPress(at: Area, e: React.PointerEvent): void {
  if (e.button !== 0 || e.pointerType === "touch" || press) return;
  const target = e.target as HTMLElement;
  // A press inside a menu or sheet that hangs off a row bubbles here through React's tree.
  if (!at.root.contains(target)) return;
  const item = target.closest<HTMLElement>("[data-drag-item]");
  const control = target.closest<HTMLElement>(CONTROLS);
  if (control && !control.hasAttribute("data-drag-handle")) return;
  if (!item && !target.closest("[data-lasso-area]")) return;
  let lasso: ReturnType<typeof startLasso> | null = null;
  const done = (dropped: boolean, held = false) => {
    if (press !== p) return;
    press = null;
    p.end();
    lasso?.end();
    if (p.mode === "wait") return;
    if (held) swallowRelease();
    else swallowClick(0);
    if (p.mode === "carry") letGo(p, dropped);
  };
  const onMove = (ev: PointerEvent) => {
    // The button came up outside the window.
    if (ev.buttons === 0) return done(false);
    stage.x.value = ev.clientX;
    stage.y.value = ev.clientY;
    if (p.mode === "wait") {
      if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) <= FOLDER_CARRY.slopPx) return;
      document.documentElement.setAttribute("data-dragging", p.item ? "files" : "lasso");
      if (p.item) lift(p);
      else {
        folderPeek.close();
        p.mode = "lasso";
        lasso = startLasso(p);
      }
    }
    lasso?.move(ev.clientX, ev.clientY);
  };
  const onUp = () => done(true);
  const onStop = () => done(false, true);
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape" || p.mode === "wait") return;
    ev.preventDefault();
    ev.stopPropagation();
    done(false, true);
  };
  const onScroll = () => (places = null);
  // The browser's own drag of a picture or a link, and of selected words.
  const onNative = (ev: Event) => ev.preventDefault();
  const p: Press = {
    at,
    x: e.clientX,
    y: e.clientY,
    item,
    mode: "wait",
    adds: e.shiftKey || e.ctrlKey || e.metaKey,
    stop: () => done(false),
    end: () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onStop);
      window.removeEventListener("blur", onStop);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("dragstart", onNative, true);
      window.removeEventListener("selectstart", onNative, true);
      document.documentElement.removeAttribute("data-dragging");
    },
  };
  press = p;
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onStop);
  window.addEventListener("blur", onStop);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("dragstart", onNative, true);
  window.addEventListener("selectstart", onNative, true);
}

/** Shift ticks from the last file clicked to this one, ctrl or cmd adds or takes off this one. */
function clickTicks(at: Area, e: React.MouseEvent, anchor: string | null): string | null {
  const item = (e.target as HTMLElement).closest<HTMLElement>("[data-drag-item]");
  if (!item || !at.root.contains(item)) return anchor;
  const key = keyOf(item);
  if (folderIdOfKey(key)) return anchor;
  const add = e.ctrlKey || e.metaKey;
  if (!e.shiftKey && !add) return key;
  const control = (e.target as HTMLElement).closest<HTMLElement>(CONTROLS);
  if (control && item.contains(control)) return anchor;
  e.preventDefault();
  e.stopPropagation();
  const order = itemsIn(at.root).map(keyOf).filter((k) => !folderIdOfKey(k));
  const ticked = at.source.ticked();
  const from = anchor ? order.indexOf(anchor) : -1;
  if (e.shiftKey && from >= 0) {
    const to = order.indexOf(key);
    const range = order.slice(Math.min(from, to), Math.max(from, to) + 1);
    at.source.onTick(add ? [...new Set([...ticked, ...range])] : range);
    return anchor;
  }
  // The file that is open counts as picked, as it does in a folder window.
  const open = at.source.open();
  const next = new Set(ticked.size === 0 && open && order.includes(open) ? [open] : ticked);
  if (!next.delete(key)) next.add(key);
  at.source.onTick([...next]);
  return key;
}

// ── The parts ───────────────────────────────────────────────────────────────

/** A page whose files and folders can be dragged. It draws the carried cards above everything. */
export function FolderDragArea({ source, className, children }: { source: FolderDragSource; className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const here = useRef<Area | null>(null);
  const anchor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!here.current) return;
    here.current.source = source;
    // Cards can come, go or shift under a file in hand (another person files one, Tidy makes a folder): look where they are until they rest.
    if (press?.mode === "carry") measureUntil = performance.now() + UNFOLD_MS;
  });
  useEffect(() => {
    if (!root.current) return;
    const mine: Area = { root: root.current, source };
    here.current = mine;
    area = mine;
    return () => {
      if (press?.at === mine) press.stop();
      folderPeek.close("now");
      if (area !== mine) return;
      if (getSession()) endSession();
      area = null;
    };
    // The latest source is kept in step above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={root}
      className={className}
      onPointerDown={(e) => {
        if (!here.current) return;
        startPeek(here.current, e);
        startPress(here.current, e);
      }}
      onClickCapture={(e) => {
        if (swallow) {
          swallow = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (here.current) anchor.current = clickTicks(here.current, e, anchor.current);
      }}
    >
      {children}
      <FolderPeek />
      <DragLayer />
    </div>
  );
}

/** What a file's row or a folder's card wears: it pales while it is carried and is empty until its file is back. */
export function useCarriedClass(key: string): string | undefined {
  const state = useRowState(key);
  return state === "gone" ? "opacity-[0.28]" : state === "out" ? "opacity-0" : undefined;
}

/** Whether files are over this place now, or on their way in. */
export function usePlaceOpen(place: string): boolean {
  const state = folderStore.useFolderState(place);
  return state === "open" || state === "taking";
}

/** Runs when a card rests on a folder of the side list that may hold folders. */
export function useFolderRest(onRest: (folderId: string) => void): void {
  const latest = useRef(onRest);
  useEffect(() => {
    latest.current = onRest;
  });
  useEffect(() => {
    const listen = (id: string) => latest.current(id);
    restListeners.add(listen);
    return () => void restListeners.delete(listen);
  }, []);
}

/** A list draws a change within this long of it. */
const LIST_CHANGE_MS = 300;
const ROW_MOVE = springCss(popSpring(1, 0.7));
const ROW_LEAVE = { duration: LIST_REFLOW.ms, easing: `cubic-bezier(${LIST_REFLOW.bezier.join()})` };

interface LeftRow {
  row: HTMLElement;
  box: DragBox;
  /** After the first card has set off. */
  delay: number;
}

/** A filed row is gone from the list at once. What it looked like fades and closes where it was, and comes up as the filed rows above it close. */
function fadeRow({ row, box, delay }: LeftRow, all: readonly LeftRow[], within: HTMLElement): void {
  const ghost = row.cloneNode(true) as HTMLElement;
  if (!ghost.animate) return;
  for (const el of [ghost, ...ghost.querySelectorAll("[id], [data-drag-item]")]) {
    el.removeAttribute("id");
    el.removeAttribute("data-drag-item");
  }
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  const frame = boxOf(within);
  Object.assign(ghost.style, { position: "absolute", pointerEvents: "none", left: px(box.x - frame.x), top: px(box.y - frame.y), width: px(box.w), height: px(box.h), margin: "0", transition: "none" });
  within.append(ghost);
  const gone = ghost.animate({ opacity: [String(FOLDER_CARRY.leftOpacity), "0"], clipPath: ["inset(0)", "inset(0 0 100% 0)"] }, { ...ROW_LEAVE, delay, fill: "both" });
  for (const above of all) if (above.box.y < box.y) ghost.animate({ translate: ["0px 0px", `0px ${-above.box.h}px`] }, { ...ROW_LEAVE, delay: above.delay, fill: "both", composite: "add" });
  void gone.finished.catch(() => {
    // Stopped by the page: the copy still goes.
  }).then(() => ghost.remove());
}

/** Rows and cards slide to their new place when files come or go, and a filed row closes. Call `before` right before the list changes. `root` is a positioned element around the list. */
export function useRowsClose(): { before: () => void; root: React.RefObject<HTMLDivElement | null> } {
  const root = useRef<HTMLDivElement>(null);
  const was = useRef<{ boxes: Map<HTMLElement, DragBox>; until: number } | null>(null);
  useLayoutEffect(() => {
    if (!was.current || !root.current) return;
    const { boxes, until } = was.current;
    const here = itemsIn(root.current);
    const carried = getSession()?.files.map((f) => f.key) ?? [];
    // Each filed row closes as its own card sets off.
    const left: LeftRow[] = here.some((el) => boxes.has(el))
      ? carried.flatMap((key, i) => {
          const row = [...boxes].find(([el]) => keyOf(el) === key && !el.isConnected && !folderIdOfKey(key));
          return row ? [{ row: row[0], box: row[1], delay: i * FOLDER_FLIGHT.staggerMs }] : [];
        })
      : [];
    let moved = left.length > 0;
    for (const row of left) fadeRow(row, left, root.current);
    for (const el of here) {
      const from = boxes.get(el);
      if (!from) continue;
      const to = boxOf(el);
      const dx = from.x - to.x;
      let dy = from.y - to.y;
      if (!dx && !dy) continue;
      moved = true;
      for (const { box, delay } of left) {
        if (box.y >= from.y || !el.animate) continue;
        dy -= box.h;
        el.animate({ translate: [`0px ${box.h}px`, "0px 0px"] }, { ...ROW_LEAVE, delay, fill: "backwards", composite: "add" });
      }
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      el.animate?.({ translate: [`${dx}px ${dy}px`, "0px 0px"] }, { duration: ROW_MOVE.ms, easing: ROW_MOVE.easing, composite: "add" });
    }
    // The card keeps the room of a closing row until it is closed, so its foot comes up with the rows.
    for (const { box, delay } of left) {
      const next = here.find((el) => (boxes.get(el)?.y ?? 0) > box.y) ?? here.findLast((el) => boxes.has(el));
      next?.closest<HTMLElement>('[data-slot="list-group"]')?.animate?.({ paddingBottom: [px(box.h), "0px"] }, { ...ROW_LEAVE, delay, fill: "backwards", composite: "add" });
    }
    // The store and the page may draw one change in two goes.
    if (moved || performance.now() > until) was.current = null;
  });
  return {
    root,
    before: () => {
      if (!root.current || prefersStillMotion()) return;
      was.current = { boxes: new Map(itemsIn(root.current).map((el) => [el, boxOf(el)])), until: performance.now() + LIST_CHANGE_MS };
    },
  };
}

const BADGE = springCss(FOLDER_CARRY.badge);

function DragLayer() {
  const session = useSession();
  if (!session) return null;
  const shown = session.files.slice(0, FOLDER_CARRY.shown);
  return createPortal(
    <div key={session.id} aria-hidden className="pointer-events-none fixed inset-0 z-[70] overflow-hidden [contain:strict]">
      {session.strip && <DropStrip spot={session.strip} />}
      {FOLDER_FLIGHT.dustAngles.map((angle) => (
        <span key={angle} ref={(el) => void (el ? drawn.dust.set(angle, el) : drawn.dust.delete(angle))} className="folder-dust absolute -left-[7px] -top-[1.5px] h-[3px] w-3.5 rounded-[2px] opacity-0" />
      ))}
      {/* The lead is drawn last, on top of the pile. */}
      {shown.map((_, i) => shown.length - 1 - i).map((at) => <CarryCard key={shown[at].key} index={at} item={shown[at]} count={at === 0 ? session.files.length : 1} />)}
    </div>,
    document.body
  );
}

function CarryCard({ index, item, count }: { index: number; item: CarriedItem; count: number }) {
  const place = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!place.current || !card.current || !sheet.current) return;
    drawn.cards.set(index, { place: place.current, card: card.current, sheet: sheet.current });
    // On the page at once, where its row is: the loop's next frame is one frame late.
    draw(null);
    return () => void drawn.cards.delete(index);
  }, [index]);
  const { width, height } = FOLDER_CARRY.card;
  const paper = FOLDER_FLIGHT.paper;
  return (
    <div ref={place} className="absolute left-0 top-0 size-0 will-change-transform">
      <div
        ref={card}
        {...stickerAttrs({ drop: "xl", dropColor: "var(--pop-tone-glow)" }, FLOATING_CARD, { left: -width / 2, top: -height / 2, width, height })}
      >
        <FileCardFace item={item} />
      </div>
      <div ref={sheet} className="absolute opacity-0" style={{ left: -paper.width / 2, top: -paper.height / 2 }}>
        <FilePaper item={item} width={paper.width} height={paper.height} />
      </div>
      {count > 1 && <Badge count={count} />}
    </div>
  );
}

/** How many files are in hand. It goes as they set off. */
function Badge({ count }: { count: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    ref.current?.animate?.({ scale: ["0", "1"] }, { duration: BADGE.ms, easing: BADGE.easing });
  }, []);
  return (
    <span ref={ref} className="folder-badge absolute left-[98px] top-[-38px] flex h-7 min-w-7 items-center justify-center rounded-[15px] px-1.5 text-[13px] font-bold tabular-nums">
      {count}
    </span>
  );
}
