"use client";

// Carrying things by hand into something else on the web (HOUP-1131, HOUP-1130,
// HOUP-1196, Guy's picks web A and fly A of Dec 23 2026). Press a thing and
// move: it lifts beside the mouse. Targets open as it passes over them, on the
// page and in a side list; rest on one in the list and it unfolds. Let go and
// the thing turns to paper, flies in and the target swallows it. A box drawn
// round things ticks them, shift and ctrl do too, and a ticked one carries them
// all. A target goes into a target the same way. While something is in hand, the
// page's places come down at the top (HOUP-1136). A target that is held shows
// what is inside (HOUP-1135, HOUP-1199, look-inside.tsx). The numbers and sums are core's
// carry.ts and carry-frames.ts, shared with the phone.
//
// Nothing here knows what is carried. A page's `source` says what its things and
// targets are, draws them and does the move (Documents: files into folders).
//
// - `CarryArea` wraps a page. Rows, cards and targets only wear data
//   attributes (`dragItem`, `dragTarget`, `dropPlace`), so at rest a page has one
//   press listener and nothing more. Places are measured when a press becomes a drag.
// - The carried cards are drawn by one frame loop, which runs only while
//   something moves, and writes transforms and opacity straight to the
//   elements: React does not draw a frame of it.
// - `flyInto` and `flyBackOut` play the same flight for a move from a menu
//   and for its Undo.
// Phone twin: carry.tsx in @homeup/ui.
import { startTransition, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  cubicBezierEase,
  dropStrip,
  dropTileOf,
  edgeScroll,
  CARRY_HAND,
  CARRY_FLIGHT,
  CARRY_FLIGHT_BACK,
  CARRY_OPEN,
  CARRY_PHASE,
  LIST_REFLOW,
  stageFrame,
  lookInside,
  flyTo,
  gulpAt,
  GONE_IN,
  openPicture,
  paperLook,
  poseOn,
  popSpring,
  setCarryStage,
  springAt,
  springCss,
  startBack,
  startIntoTile,
  startFlight,
  startHome,
  type CarriedItem,
  type CarryFace,
  type DragBox,
  quickDropAt,
  type DropPlace,
  type DropStripSpot,
  type LookInsideSession,
} from "@homeup/core";
import { CarryCardFace, FLOATING_CARD } from "@/components/ui/carry-card-face";
import { foldInside, LookInside, startHold } from "@/components/ui/look-inside";
import { DropStrip } from "@/components/ui/drop-strip";
import { stickerAttrs } from "@/components/ui/sticker";
import { boxOf, drawn, carryStage as stage, carryStore, type CarryTile } from "@/lib/carry-stage";
import { prefersStillMotion } from "@/lib/still-motion";

const { callLanded, clearStates, putStripAway, session: getSession, setTargetStates, setRowStates, setSession, shutThen, stopShut, untilLanded, useRowState, useSession } = carryStore;

/** What a page knows about its things and targets. Asked during a drag, never at rest. Keys are the list's own. A target has an id, and a key too when it can be carried itself; the top level is null. */
export interface CarrySource {
  /** What a press on this one picks up, it first: it alone, or every ticked thing. */
  held: (key: string) => string[];
  /** A thing or a target as it is carried. */
  item: (key: string) => CarryFace | null;
  /** What a held target shows, and the target's own key. */
  look: (targetId: string) => Pick<LookInsideSession, "target" | "key" | "items" | "line"> | null;
  /** One that was picked out of a look inside, or the target itself: opens it, as a click on its row or card does. */
  onOpen: (key: string) => void;
  canDrop: (keys: readonly string[], into: string | null) => boolean;
  /** Let go over a target. They are on their way in; put them there now. */
  onDrop: (keys: string[], into: string | null, landed: Promise<void>) => void;
  /** The places at the top for these. */
  tiles: (keys: string[]) => CarryTile[];
  /** Let go over one of those. `home` ends when the cards are back on their rows, or in the tile. */
  onTile: (keys: string[], tileId: string, home: Promise<void>) => void;
  ticked: () => ReadonlySet<string>;
  /** The one that is open beside the list or over it; null for none. */
  open: () => string | null;
  /** The ticked ones, exactly. */
  onTick: (keys: string[]) => void;
}

/** A row or card that can be dragged. */
export const dragItem = (key: string) => ({ "data-drag-item": key });
/** A target that can be dragged into another one. It is never ticked. */
export const dragTarget = (key: string) => ({ "data-drag-item": key, "data-drag-target": "" });
/** A place to drop on: `p:` a target on the page, `t:` its row in a side list. `t:` alone is the top level. */
export const dropPlace = (kind: "p" | "t", targetId: string | null) => ({ "data-drop-place": `${kind}:${targetId ?? ""}` });
/** A target that shows what is inside while it is held (HOUP-1135). */
export const holdTarget = (targetId: string) => ({ "data-hold-target": targetId });
/** A control that is itself what you drag (a card's own button). Any other button or field inside keeps its press. */
export const DRAG_HANDLE = { "data-drag-handle": "" };
/** Empty space where a press and a move draw a box round things. */
export const LASSO_AREA = { "data-lasso-area": "" };

const CONTROLS = 'button, a, input, textarea, select, label, [contenteditable="true"], [role="menu"], [role="dialog"], [data-no-drag]';
/** A card sent from a menu lifts this long before it flies. */
const SEND_LIFT_MS = 130;
/** The side list unfolds and cards shift under the mouse for this long, so places are measured again. */
const UNFOLD_MS = 700;
const ROW_BACK = springCss(CARRY_FLIGHT_BACK.bounce);
const flyEase = (p: number) => cubicBezierEase(...CARRY_FLIGHT.bezier, p);
const idOf = (place: string) => place.slice(2) || null;

// ── The page on the screen ──────────────────────────────────────────────────

interface Area {
  root: HTMLElement;
  source: CarrySource;
}
let area: Area | null = null;
let run = 0;
/** What is in hand came out of this target, which was held open: it goes back in there. */
let cameOutOf: string | null = null;
/** A finger has it, not a mouse: it lies under the finger, not beside it. */
let byFinger = false;
const restListeners = new Set<(targetId: string) => void>();

const onScreen = (box: DragBox) => box.h > 0 && box.y + box.h > 4 && box.y < window.innerHeight - 4;
const itemsIn = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-drag-item]")];
const keyOf = (el: HTMLElement) => el.dataset.dragItem ?? "";
const canTick = (el: HTMLElement) => !el.hasAttribute("data-drag-target");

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

/** Where a place's paper goes: its target's picture, once open. The top level has a small icon and no target, so its paper is sized as for one. */
function pictureOn(root: HTMLElement, place: string): DropPlace | null {
  const el = placesIn(root).find((p) => placeOf(p) === place)?.querySelector("[data-target-picture]");
  if (!el) return null;
  const box = boxOf(el);
  const w = Math.max(box.w, 32);
  const picture = { x: box.x + (box.w - w) / 2, y: box.y, w, h: Math.max(box.h, 26) };
  return box.w > 0 && onScreen(picture) ? openPicture(place, picture) : null;
}

/** A target in view: its card first, then its row in the side list. */
const targetInView = (root: HTMLElement, targetId: string) => pictureOn(root, `p:${targetId}`) ?? pictureOn(root, `t:${targetId}`);

/** The place opens. Every other target keeps its count until the things are in: the same target in the side list, and the ones above it. */
function setTaking(at: Area, place: string): void {
  setTargetStates(placesIn(at.root).map(placeOf).filter((p) => p !== place), "waits");
  setTargetStates([place], "taking");
}

function carriedItems(at: Area, keys: readonly string[], pressed?: HTMLElement): CarriedItem[] {
  // A target is in the side list and on the page; its card comes later, so that one is lifted.
  const rows = new Map(itemsIn(at.root).map((el) => [keyOf(el), el]));
  if (pressed) rows.set(keyOf(pressed), pressed);
  return keys.flatMap((key) => {
    const item = at.source.item(key);
    const el = rows.get(key);
    const box = el ? boxOf(el) : null;
    return item ? [{ ...item, box: box && onScreen(box) ? box : null }] : [];
  });
}

// ── The run of one move ─────────────────────────────────────────────────────

/** Everything back in its place, at once. */
function endSession(): void {
  stopShut();
  stopLoop();
  stage.phase.value = CARRY_PHASE.rest;
  stage.over.value = null;
  stage.taking.value = null;
  clearStates();
  setSession(null);
  callLanded();
}

function begin(at: Area, items: CarriedItem[], strip: DropStripSpot<CarryTile> | null = null): void {
  if (getSession()) endSession();
  cameOutOf = null;
  const lead = items.find((f) => f.box)?.box ?? { x: 0, y: 0, w: 0, h: 0 };
  setCarryStage(stage, items.slice(0, CARRY_HAND.shown).map((f) => poseOn(f.box ?? lead)));
  stage.screen.value = { width: window.innerWidth, height: window.innerHeight, lift: 0 };
  setSession({ id: ++run, items, dock: null, page: [], strip, sectionId: undefined });
  area = at;
}

/** The things are in, or back: the target shuts, then the layer leaves. */
function finish(back: boolean): void {
  const place = stage.taking.value;
  stage.phase.value = CARRY_PHASE.rest;
  stage.taking.value = null;
  const items = getSession()?.items ?? [];
  if (back) {
    setRowStates(items.map((f) => f.key), null);
    const rows = area ? itemsIn(area.root).filter((el) => items.some((f) => f.key === keyOf(el))) : [];
    for (const row of rows) row.animate?.({ opacity: [1, 1], scale: [String(CARRY_FLIGHT_BACK.from), "1"] }, { duration: ROW_BACK.ms, easing: ROW_BACK.easing });
  }
  // The new counts roll up as the target shuts.
  if (place) setTargetStates([place], "near");
  if (area) setTargetStates(placesIn(area.root).map(placeOf).filter((p) => p !== place), null);
  callLanded();
  shutThen(endSession);
}

/**
 * A move that no hand made: from a menu, the select bar, or the Assistant.
 * The things lift off their rows and fly to the target. Null when the page
 * cannot show it (the row or the target is out of view, or motion is still);
 * the caller then moves them its own way.
 */
export function flyInto(keys: readonly string[], targetId: string): Promise<void> | null {
  const at = area;
  if (!at || getSession() || prefersStillMotion()) return null;
  const items = carriedItems(at, keys).filter((f) => f.box);
  const to = targetInView(at.root, targetId);
  if (items.length === 0 || !to) return null;
  begin(at, items);
  setRowStates(keys, "gone");
  setTaking(at, to.id);
  const landed = untilLanded();
  startFlight(stage, to.id, to, SEND_LIFT_MS);
  startLoop();
  return landed;
}

/** Resolves once `flyInto` can show the next things. */
export const carryRest = carryStore.untilRest;

/** Undo: once the rows are back in the list, their things come out of the target again. */
export function flyBackOut(keys: readonly string[], targetId: string): void {
  const at = area;
  if (!at || prefersStillMotion()) return;
  if (getSession()) endSession();
  setRowStates(keys, "out");
  // The list draws the rows first; their places are not known before.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const items = carriedItems(at, keys).filter((f) => f.box);
      const from = targetInView(at.root, targetId);
      if (!from || items.length === 0) return endSession();
      begin(at, items);
      setRowStates(items.map((f) => f.key), "out");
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
/** The target that swallowed the last thing, whose gulp runs on after the flight. */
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
  if (dropTileOf(stage.over.value)) return;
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
  if (stage.phase.value === CARRY_PHASE.carry) {
    stage.lift.value = springAt(CARRY_HAND.lift.spring, (now - liftedAt) / 1000, CARRY_HAND.lift.velocity);
    rollPage(at, Math.min(34, dt));
    if (!places || now < measureUntil) places = measurePlaces(at, session.items.map((f) => f.key));
  }
  const was = stage.over.value;
  const event = stageFrame(stage, { page: places ?? [], strip: session.strip?.places, dock: null, inner: false, mouse: !byFinger }, flyEase, dt);
  if (event === "over") {
    if (was) setTargetStates([was], "near");
    if (stage.over.value) setTargetStates([stage.over.value], "open");
  } else if (event === "rest" && stage.over.value?.startsWith("t:")) {
    const id = idOf(stage.over.value);
    if (id) restListeners.forEach((listen) => listen(id));
    measureUntil = now + UNFOLD_MS;
  } else if (event === "landed" || event === "in") gulpFrom = now;
  if (gulpFrom) {
    stage.gulp.value = Math.min(1, (now - gulpFrom) / CARRY_FLIGHT.dustMs);
    if (stage.gulp.value === 1) gulpFrom = 0;
  }
  draw(stage.taking.value ?? takenBy);
  if (stage.taking.value) takenBy = stage.taking.value;
  if (event === "home") return endSession();
  if (event === "inTile") {
    // The strip is still on its way up.
    callLanded();
    shutThen(endSession);
  }
  if (event === "in" || event === "back") finish(event === "back");
  if (stage.phase.value !== CARRY_PHASE.rest || gulpFrom) frame = requestAnimationFrame(onFrame);
}
const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const share = (n: number) => String(Math.round(n * 1000) / 1000);

/** Writes this frame to the elements. Only transforms and opacity, so the browser lays nothing out. */
function draw(taking: string | null): void {
  const { poses, plans, drops, gulp, landed } = stage;
  for (const [i, { place, card, sheet }] of drawn.cards) {
    const pose = poses.value[i];
    if (!pose) continue;
    place.style.opacity = pose.paper === GONE_IN ? "0" : share(pose.fade ?? 1);
    place.toggleAttribute("data-off", stage.phase.value === CARRY_PHASE.fly);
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
      const { dropFrom, dropTo } = CARRY_FLIGHT;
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
    // The target's foot: the paper's spot is 10 k above its top, and it is 62 / 76 as tall as it is wide.
    const y = plan.to.y + 10 * k + ((k * 76 * (1 + CARRY_OPEN.grow) * 62) / 76) * 0.96;
    tick.style.opacity = share(1 - p * p);
    tick.style.transform = `translate(${px(plan.to.x)},${px(y)}) rotate(${angle}deg) translateX(${px(CARRY_FLIGHT.dustFrom * k + CARRY_FLIGHT.dustBy * p)}) scaleX(${share(1 - 0.7 * p)})`;
  }
}

// ── The mouse ───────────────────────────────────────────────────────────────

interface Press {
  at: Area;
  x: number;
  y: number;
  /** What the mouse went down on: a row or card, or empty space. */
  item: HTMLElement | null;
  /** The target that is held open, when the item is a card of its fan. */
  from: string | undefined;
  /** A finger, not a mouse. */
  finger: boolean;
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

/** A press on a target's card, by mouse or finger, that may become a hold. */
function startPeek(at: Area, e: React.PointerEvent): void {
  const target = e.target as HTMLElement;
  const card = at.root.contains(target) ? target.closest<HTMLElement>("[data-hold-target]") : null;
  const control = target.closest<HTMLElement>(CONTROLS);
  if (!card || (control && !control.hasAttribute("data-drag-handle"))) return;
  startHold(card, e, {
    open: () => {
      const inside = at.source.look(card.dataset.holdTarget ?? "");
      const picture = card.querySelector("[data-target-picture]");
      if (!inside || !picture) return null;
      // From here on the press picks a card. The target is dragged by a press of its own.
      press?.stop();
      return { ...inside, card: boxOf(card), picture: boxOf(picture), top: topOf(at) };
    },
    released: () => swallowClick(LATE_CLICK_MS),
    pick: (key) => {
      foldInside();
      at.source.onOpen(key);
    },
  });
}

function lift(p: Press): void {
  if (!p.item) return;
  const { at } = p;
  const keys = at.source.held(keyOf(p.item));
  const items = carriedItems(at, keys, p.item);
  if (items.length === 0) return;
  // With other ticked things in the hand, each goes to its own row, or to where the open target is.
  const picture = p.from ? lookInside.session()?.picture : undefined;
  // Out of a target that is held open, or that target itself.
  foldInside(p.from ? "back" : "taken", p.from && keyOf(p.item));
  p.mode = "carry";
  const page = at.root.getBoundingClientRect();
  begin(at, items, dropStrip(at.source.tiles(items.map((f) => f.key)), { left: page.left, width: page.width, top: topOf(at) }));
  byFinger = p.finger;
  if (p.from && items.length === 1) cameOutOf = p.from;
  else if (picture) stage.homes.value = carriedItems(at, keys).slice(0, CARRY_HAND.shown).map((f) => poseOn(f.box ?? picture));
  setRowStates(items.map((f) => f.key), "gone");
  stage.lastX.value = p.x;
  liftedAt = performance.now();
  if (prefersStillMotion()) liftedAt -= 5000;
  places = null;
  stage.phase.value = CARRY_PHASE.carry;
  startLoop();
}

/** The cards set off to where they were lifted: their rows, or the target that one came out of. */
function sendHome(at: Area): void {
  const to = cameOutOf && targetInView(at.root, cameOutOf);
  if (!to) return startHome(stage);
  setTaking(at, to.id);
  startFlight(stage, to.id, to, 0);
}

function letGo(p: Press, dropped: boolean): void {
  const session = getSession();
  if (!session || stage.phase.value !== CARRY_PHASE.carry) return;
  const under = () => quickDropAt({ x: stage.x.value, y: stage.y.value }, { page: places ?? measurePlaces(p.at, session.items.map((f) => f.key)), docked: false, mouse: !byFinger }, window.innerHeight);
  const place = dropped ? (stage.over.value ?? under()) : null;
  putStripAway();
  const tileId = dropTileOf(place);
  const box = session.strip?.places.find((s) => s.id === place);
  if (tileId && box) {
    setTargetStates([box.id], "near");
    const home = untilLanded();
    if (prefersStillMotion()) endSession();
    else if (session.strip?.tiles.find((t) => t.id === tileId)?.end === "tile") startIntoTile(stage, box);
    else sendHome(p.at);
    p.at.source.onTile(session.items.map((f) => f.key), tileId, home);
    return;
  }
  if (!place) {
    if (stage.over.value) setTargetStates([stage.over.value], "near");
    if (prefersStillMotion()) endSession();
    else sendHome(p.at);
    return;
  }
  const keys = session.items.map((f) => f.key);
  setTaking(p.at, place);
  const landed = untilLanded();
  const picture = pictureOn(p.at.root, place);
  if (!picture || prefersStillMotion()) endSession();
  else flyTo(stage, place, [picture], [], false);
  p.at.source.onDrop(keys, idOf(place), landed);
}

/** The box that a mouse draws round things. The rows under it are ticked as it touches them. */
function startLasso(p: Press): { move: (x: number, y: number) => void; end: () => void } {
  const scroller = scrollerOf(p.at.root);
  const from = scroller?.scrollTop ?? 0;
  const rows = itemsIn(p.at.root).filter(canTick).map((el) => ({ key: keyOf(el), ...boxOf(el) }));
  const before = p.adds ? [...p.at.source.ticked()] : [];
  const box = document.createElement("div");
  box.className = "carry-lasso";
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
  if (e.button !== 0 || press) return;
  const target = e.target as HTMLElement;
  const item = target.closest<HTMLElement>("[data-drag-item]");
  // Over the page while a target is held open: a card of its fan, or the target itself.
  if (target.closest("[data-look-inside]")) {
    if (!item) return;
  } else {
    // A finger scrolls the page. It drags only what is over it.
    if (e.pointerType === "touch") return;
    // A press inside a menu or sheet that hangs off a row bubbles here through React's tree.
    if (!at.root.contains(target)) return;
    const control = target.closest<HTMLElement>(CONTROLS);
    if (control && !control.hasAttribute("data-drag-handle")) return;
    if (!item && !target.closest("[data-lasso-area]")) return;
  }
  let lasso: ReturnType<typeof startLasso> | null = null;
  let moved = false;
  const done = (dropped: boolean, held = false) => {
    if (press !== p) return;
    press = null;
    p.end();
    lasso?.end();
    // It moved on something that cannot be carried: that is no click either.
    if (p.mode === "wait") return void (moved && swallowClick(0));
    if (held) swallowRelease();
    else swallowClick(0);
    if (p.mode === "carry") letGo(p, dropped);
  };
  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    // The button came up outside the window.
    if (ev.buttons === 0) return done(false);
    stage.x.value = ev.clientX;
    stage.y.value = ev.clientY;
    if (p.mode === "wait") {
      if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) <= CARRY_HAND.slopPx) return;
      moved = true;
      if (p.item) lift(p);
      else {
        p.mode = "lasso";
        lasso = startLasso(p);
      }
      if (p.mode !== "wait") document.documentElement.setAttribute("data-dragging", p.item ? "items" : "lasso");
    }
    lasso?.move(ev.clientX, ev.clientY);
  };
  const onUp = (ev: PointerEvent) => ev.pointerId === e.pointerId && done(true);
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
    from: item?.dataset.fromTarget,
    finger: e.pointerType === "touch",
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

/** Shift ticks from the last thing clicked to this one, ctrl or cmd adds or takes off this one. */
function clickTicks(at: Area, e: React.MouseEvent, anchor: string | null): string | null {
  const item = (e.target as HTMLElement).closest<HTMLElement>("[data-drag-item]");
  if (!item || !at.root.contains(item)) return anchor;
  const key = keyOf(item);
  if (!canTick(item)) return anchor;
  const add = e.ctrlKey || e.metaKey;
  if (!e.shiftKey && !add) return key;
  const control = (e.target as HTMLElement).closest<HTMLElement>(CONTROLS);
  if (control && item.contains(control)) return anchor;
  e.preventDefault();
  e.stopPropagation();
  const order = itemsIn(at.root).filter(canTick).map(keyOf);
  const ticked = at.source.ticked();
  const from = anchor ? order.indexOf(anchor) : -1;
  if (e.shiftKey && from >= 0) {
    const to = order.indexOf(key);
    const range = order.slice(Math.min(from, to), Math.max(from, to) + 1);
    at.source.onTick(add ? [...new Set([...ticked, ...range])] : range);
    return anchor;
  }
  // The thing that is open counts as picked, as it does in a folder window of a computer.
  const open = at.source.open();
  const next = new Set(ticked.size === 0 && open && order.includes(open) ? [open] : ticked);
  if (!next.delete(key)) next.add(key);
  at.source.onTick([...next]);
  return key;
}

// ── The parts ───────────────────────────────────────────────────────────────

/** A page whose things and targets can be dragged. It draws the carried cards above everything. */
export function CarryArea({ source, className, children }: { source: CarrySource; className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const here = useRef<Area | null>(null);
  const anchor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!here.current) return;
    here.current.source = source;
    // The page went on to a list without the target that is held open.
    const inside = lookInside.session();
    if (inside?.waits && ![...here.current.root.querySelectorAll<HTMLElement>("[data-hold-target]")].some((el) => el.dataset.holdTarget === inside.target.id)) lookInside.close("now");
    // Cards can come, go or shift under a thing in hand (another person moves one, an Assistant makes a target): look where they are until they rest.
    if (press?.mode === "carry") measureUntil = performance.now() + UNFOLD_MS;
  });
  useEffect(() => {
    if (!root.current) return;
    const mine: Area = { root: root.current, source };
    here.current = mine;
    area = mine;
    return () => {
      if (press?.at === mine) press.stop();
      lookInside.close("now");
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
      <LookInside onOpen={(key) => here.current?.source.onOpen(key)} />
      <DragLayer />
    </div>
  );
}

/** What a thing's row or a target's card wears: it pales while it is carried and is empty until its thing is back. */
export function useCarriedClass(key: string): string | undefined {
  const state = useRowState(key);
  return state === "gone" ? "opacity-[0.28]" : state === "out" ? "opacity-0" : undefined;
}

/** Whether things are over this place now, or on their way in. */
export function usePlaceOpen(place: string): boolean {
  const state = carryStore.useTargetState(place);
  return state === "open" || state === "taking";
}

/** Runs when a card rests on a target of the side list that may hold targets. */
export function useTargetRest(onRest: (targetId: string) => void): void {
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
  const gone = ghost.animate({ opacity: [String(CARRY_HAND.leftOpacity), "0"], clipPath: ["inset(0)", "inset(0 0 100% 0)"] }, { ...ROW_LEAVE, delay, fill: "both" });
  for (const above of all) if (above.box.y < box.y) ghost.animate({ translate: ["0px 0px", `0px ${-above.box.h}px`] }, { ...ROW_LEAVE, delay: above.delay, fill: "both", composite: "add" });
  void gone.finished.catch(() => {
    // Stopped by the page: the copy still goes.
  }).then(() => ghost.remove());
}

/** Rows and cards slide to their new place when things come or go, and a filed row closes. Call `before` right before the list changes. `root` is a positioned element around the list. */
export function useRowsClose(): { before: () => void; root: React.RefObject<HTMLDivElement | null> } {
  const root = useRef<HTMLDivElement>(null);
  const was = useRef<{ boxes: Map<HTMLElement, DragBox>; until: number } | null>(null);
  useLayoutEffect(() => {
    if (!was.current || !root.current) return;
    const { boxes, until } = was.current;
    const here = itemsIn(root.current);
    const carried = getSession()?.items.map((f) => f.key) ?? [];
    // Each filed row closes as its own card sets off.
    const left: LeftRow[] = here.some((el) => boxes.has(el))
      ? carried.flatMap((key, i) => {
          const row = [...boxes].find(([el]) => keyOf(el) === key && !el.isConnected && canTick(el));
          return row ? [{ row: row[0], box: row[1], delay: i * CARRY_FLIGHT.staggerMs }] : [];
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

const BADGE = springCss(CARRY_HAND.badge);

function DragLayer() {
  const session = useSession();
  if (!session) return null;
  const shown = session.items.slice(0, CARRY_HAND.shown);
  return createPortal(
    <div key={session.id} aria-hidden className="pointer-events-none fixed inset-0 z-[70] overflow-hidden [contain:strict]">
      {session.strip && <DropStrip spot={session.strip} />}
      {CARRY_FLIGHT.dustAngles.map((angle) => (
        <span key={angle} ref={(el) => void (el ? drawn.dust.set(angle, el) : drawn.dust.delete(angle))} className="carry-dust absolute -left-[7px] -top-[1.5px] h-[3px] w-3.5 rounded-[2px] opacity-0" />
      ))}
      {/* The lead is drawn last, on top of the pile. */}
      {shown.map((_, i) => shown.length - 1 - i).map((at) => <CarryCard key={shown[at].key} index={at} item={shown[at]} count={at === 0 ? session.items.length : 1} />)}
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
  const { width, height } = CARRY_HAND.card;
  const paper = CARRY_FLIGHT.paper;
  return (
    <div ref={place} className="absolute left-0 top-0 size-0 will-change-transform">
      <div
        ref={card}
        {...stickerAttrs({ drop: "xl", dropColor: "var(--pop-tone-glow)" }, FLOATING_CARD, { left: -width / 2, top: -height / 2, width, height })}
      >
        <CarryCardFace item={item} />
      </div>
      <div ref={sheet} className="absolute opacity-0" style={{ left: -paper.width / 2, top: -paper.height / 2 }}>
        {item.sheet(paper)}
      </div>
      {count > 1 && <Badge count={count} />}
    </div>
  );
}

/** How many things are in hand. It goes as they set off. */
function Badge({ count }: { count: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    ref.current?.animate?.({ scale: ["0", "1"] }, { duration: BADGE.ms, easing: BADGE.easing });
  }, []);
  return (
    <span ref={ref} className="carry-badge absolute left-[98px] top-[-38px] flex h-7 min-w-7 items-center justify-center rounded-[15px] px-1.5 text-[13px] font-bold tabular-nums">
      {count}
    </span>
  );
}
