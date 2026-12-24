// Moving files into folders by hand (HOUP-1129, HOUP-1130, HOUP-1131): the
// numbers and the sums behind the carried card, the dock of folders, the drop
// and the flight into a folder. Guy's picks of Dec 23 2026 (drag A, fly A, web
// A), with the pick page's own values. Each app only reads the finger and
// draws: the phone runs these on its UI thread, the web in its frame.
//
// Every "how fast" here is a time in ms, never a share per frame, so a 120 Hz
// phone and a 60 Hz laptop move the same.
import { popSpring } from '../../pop-motion';
import type { DocumentFolder } from '../../types';
import { foldersInParent, MY_FILES_VIEW } from './document-folders';

/** Picking up and carrying. */
export const FOLDER_CARRY = {
  /** A mouse has to travel this far before a press is a drag. */
  slopPx: 7,
  /** A hold let go this near to where it started was no drag: it opens the menu. */
  stillPx: 9,
  card: { width: 232, height: 52 },
  /** How many cards of a bigger pile are drawn; the badge counts them all. */
  shown: 4,
  lift: { spring: popSpring(0.6, 0.42), velocity: 4, grow: 0.03 },
  badge: popSpring(0.75, 0.6),
  /** How far each card of the pile trails the finger. */
  lagMs: [24, 58, 92] as const,
  scaleLagMs: 60,
  leanLagMs: 50,
  speedLagMs: 58,
  /** The pile: a lean and a sideways step per card, then a step down. */
  leadLean: -1.2,
  leans: [3.4, -3] as const,
  steps: [7, -6] as const,
  stepDown: 5,
  /** Degrees per px a ms of sideways speed, and the most it leans. */
  leanPerSpeed: 9,
  leanMost: 12,
  /** Over a folder the card draws back, so the folder shows. */
  overScale: 0.74,
  /** The card sits above a finger, and below and beside a mouse. */
  offset: { touch: { x: 0, y: -38 }, mouse: { x: 96, y: 34 } },
  /** Near a side the card stops this far in, and gives a fifth of the rest. */
  sideInset: 104,
  sidePull: 0.8,
  /** With the dock out the card stays this far above the bottom. */
  dockClear: 190,
  /** What stays behind in the list. */
  leftOpacity: 0.28,
  home: popSpring(0.95, 0.74),
} as const;

/** The dock of folders that rises at the thumb when the page's own folders are off the screen. */
export const FOLDER_DOCK = {
  height: 92,
  /** From the screen's sides and its bottom. */
  inset: { left: 8, right: 12, bottom: 12 },
  item: { width: 51, folder: 46, height: 55 },
  gap: 3,
  /** A name's line, before it grows. */
  nameHeight: 13,
  /** A folder opened in the dock: its own folders stand further apart. */
  innerGap: 20,
  /** Inside the dock's edge: beside its icons, and under them. */
  pad: { side: 8, scrollSide: 14, under: 11.5 },
  /** With more folders than this the dock scrolls, or with fewer when they would not fit the screen. */
  still: 6,
  scrollGap: 7,
  hideBy: 130,
  tabsOutBy: 110,
  in: popSpring(1, 0.62),
  out: popSpring(0.8, 1),
  swap: popSpring(0.7, 1),
  tabsOut: popSpring(0.8, 1),
  /** Icons grow under the thumb, most right under it. */
  grow: { radius: 88, lift: 26, scale: 0.5, lagMs: 39, from: 230, full: 130 },
  /** The dock rolls while the thumb rests this near a side. */
  edge: { zone: 74, below: 190, pxPerMs: 0.62 },
  /** How far above an icon, and beside its middle, still counts as on it. */
  reach: { up: 60, side: 40 },
  /** Under this line and on no icon, a drop is no drop. */
  deadZone: 110,
  /** The folders on the page count as seen while this much of the page shows them. */
  seenBelow: 90,
} as const;

/** The page itself scrolls while a card is held near its top or bottom. */
export const FOLDER_EDGE_SCROLL = { zone: 110, pxPerMs: 0.95 } as const;

/** Rest this long on a folder that holds folders, and it opens. */
export const FOLDER_REST_MS = 620;

/** A folder's front tips open under a card, and shuts after. */
export const FOLDER_OPEN = { open: popSpring(0.8, 0.5), shut: popSpring(0.8, 0.42), tiltDeg: -30, squash: 0.1, grow: 0.13, growCard: 0.55, least: -0.25, most: 1.3 } as const;

/** A finger that rests: its row starts to tremble, then it is held. */
export const FOLDER_HOLD = { ms: 420, trembleAtMs: 140 } as const;

/** How far to the side a held row stands, `a` of the way from its first tremble to the hold. */
export function holdTremble(a: number): number {
  'worklet';
  const { ms, trembleAtMs } = FOLDER_HOLD;
  return Math.sin((trembleAtMs + a * (ms - trembleAtMs)) / 14) * 1.6 * a;
}

/** A folder's picture grows from here as it opens, and its front tips from here. In shares of its box. */
export const FOLDER_PIVOT = { picture: 0.88, front: 0.92 } as const;

/** The way into the folder: the card turns to paper on an arc, drops in, and the folder swallows it. */
export const FOLDER_FLIGHT = {
  bezier: [0.45, 0, 0.55, 1] as const,
  ms: { base: 250, perPx: 0.5, least: 300, most: 560 },
  arc: { base: 26, perPx: 0.18, most: 84 },
  /** The lean at the top of the arc. */
  lean: 14,
  /** Between two files of one move. */
  staggerMs: 95,
  paper: { width: 44, height: 52 },
  dropMs: 150,
  /** The paper starts this far above its slot and ends this far in it, in % of its height. */
  dropFrom: -66,
  dropTo: 4,
  squashMs: 180,
  squashAt: 0.35,
  squash: { x: 1.07, y: 0.88 },
  dustMs: 280,
  dustAngles: [165, 195, -15, 15, 180, 0] as const,
  dustFrom: 38,
  dustBy: 16,
  toastMs: 6500,
} as const;

/** Undo flies the paper back out, a little slower. */
export const FOLDER_FLIGHT_BACK = { base: 280, perPx: 0.5, least: 320, most: 580, bounce: popSpring(0.7, 0.5), from: 1.04 } as const;

export interface DragPoint {
  x: number;
  y: number;
}

export interface DragBox extends DragPoint {
  w: number;
  h: number;
}

export interface CarryPose extends DragPoint {
  scale: number;
  lean: number;
}

function clamp(value: number, low: number, high: number): number {
  'worklet';
  return Math.min(high, Math.max(low, value));
}

function mix(from: number, to: number, share: number): number {
  'worklet';
  return from + (to - from) * share;
}

/** 0 before `from`, 1 after `to`, and an even curve between. */
export function smoothStep(from: number, to: number, value: number): number {
  'worklet';
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** One frame of a value that trails its mark by about `lagMs`. */
export function trail(value: number, mark: number, dtMs: number, lagMs: number): number {
  'worklet';
  return mix(value, mark, 1 - Math.exp(-dtMs / lagMs));
}

export interface CarryFrame {
  finger: DragPoint;
  /** Sideways speed, px a ms, already smoothed (`trail` with `speedLagMs`). */
  speed: number;
  /** 0 on the page to 1 lifted; the spring runs past 1. */
  lift: number;
  mouse: boolean;
  /** The dock is out. */
  docked: boolean;
  /** A folder is under the finger. */
  over: boolean;
  screen: { width: number; height: number };
  dtMs: number;
}

/** Where card `index` of the pile is, one frame on. */
export function carryStep(card: CarryPose, index: number, frame: CarryFrame): CarryPose {
  'worklet';
  const { finger, screen, dtMs } = frame;
  const offset = frame.mouse ? FOLDER_CARRY.offset.mouse : FOLDER_CARRY.offset.touch;
  const lag = FOLDER_CARRY.lagMs[Math.min(index, 2)];
  const inset = FOLDER_CARRY.sideInset;
  const inside = clamp(finger.x, inset, Math.max(inset, screen.width - inset));
  const side = index === 0 ? 0 : FOLDER_CARRY.steps[(index - 1) % 2];
  const lean = index === 0 ? FOLDER_CARRY.leadLean : FOLDER_CARRY.leans[(index - 1) % 2];
  const x = mix(finger.x, inside, FOLDER_CARRY.sidePull) + offset.x + side;
  const above = finger.y + offset.y;
  const y = (frame.docked ? Math.min(above, screen.height - FOLDER_CARRY.dockClear) : above) + Math.min(index, 3) * FOLDER_CARRY.stepDown;
  const scale = (1 + FOLDER_CARRY.lift.grow * frame.lift) * (frame.over ? FOLDER_CARRY.overScale : 1) * (index > 2 ? 0.96 : 1);
  const tilt = lean * frame.lift + clamp(frame.speed * FOLDER_CARRY.leanPerSpeed, -FOLDER_CARRY.leanMost, FOLDER_CARRY.leanMost);
  return {
    x: trail(card.x, x, dtMs, lag),
    y: trail(card.y, y, dtMs, lag),
    scale: trail(card.scale, scale, dtMs, FOLDER_CARRY.scaleLagMs),
    lean: trail(card.lean, tilt, dtMs, FOLDER_CARRY.leanLagMs),
  };
}

/** How far the dock rolls this frame, in px; 0 while the thumb is not at a side of it. */
export function dockRoll(finger: DragPoint, screen: { width: number; height: number }, dtMs: number): number {
  'worklet';
  const { zone, below, pxPerMs } = FOLDER_DOCK.edge;
  if (finger.y < screen.height - below) return 0;
  const right = finger.x - (screen.width - zone);
  const push = right > 0 ? right / zone : finger.x < zone ? (finger.x - zone) / zone : 0;
  return push * pxPerMs * dtMs;
}

/** How much a dock icon grows, 0 to 1, for a thumb at `finger` and an icon whose middle is at `middle`. */
export function dockGrow(middle: number, finger: DragPoint, screenHeight: number): number {
  'worklet';
  const { radius, from, full } = FOLDER_DOCK.grow;
  return smoothStep(screenHeight - from, screenHeight - full, finger.y) * Math.max(0, 1 - Math.abs(middle - finger.x) / radius);
}

/**
 * Whether the name under a dock icon shows. Icons grow and rise with the
 * thumb, so two names side by side can run into each other: then the one that
 * grew more keeps its place. `names` are the names' own widths, before they
 * grow, and `step` is the way from one icon to the next (`dockFit`).
 */
export function dockNameShows(index: number, grown: readonly number[], names: readonly number[], step: number): boolean {
  'worklet';
  const { grow, nameHeight } = FOLDER_DOCK;
  const mine = grown[index] ?? 0;
  const scale = 1 + grow.scale * mine;
  for (let by = -1; by <= 1; by += 2) {
    const next = grown[index + by] ?? 0;
    // As big: the first of the two.
    if (next < mine || (next === mine && by > 0)) continue;
    const wide = ((names[index] ?? 0) * scale + (names[index + by] ?? 0) * (1 + grow.scale * next)) / 2 > step;
    // The bigger one also stands higher: past this it is clear above this one. And it may be hidden itself.
    if (wide && grow.lift * (next - mine) < nameHeight * scale && dockNameShows(index + by, grown, names, step)) return false;
  }
  return true;
}

/** How far the page scrolls this frame, in px; negative goes up. */
export function edgeScroll(y: number, screenHeight: number, dtMs: number): number {
  'worklet';
  const { zone, pxPerMs } = FOLDER_EDGE_SCROLL;
  const low = y - (screenHeight - zone);
  const push = y < zone ? (y - zone) / zone : low > 0 ? low / zone : 0;
  return clamp(push, -1, 1) * pxPerMs * dtMs;
}

/** Whether the page's own folders are on the screen, so the dock is not needed. */
export function foldersSeen(folders: DragBox | null, screenHeight: number): boolean {
  'worklet';
  return folders !== null && folders.y + folders.h > FOLDER_DOCK.seenBelow && folders.y < screenHeight - FOLDER_DOCK.deadZone;
}

export interface DropPlace extends DragBox {
  id: string;
}

function inBox(point: DragPoint, box: DragBox, margin: number): boolean {
  'worklet';
  return point.x > box.x - margin && point.x < box.x + box.w + margin && point.y > box.y - margin && point.y < box.y + box.h + margin;
}

/**
 * The place under the finger, or null: a drop place at the top first
 * (`places`), then the dock, then the folders on the page. The dock is
 * forgiving: the nearest icon counts from well above it, and nothing behind
 * it can be hit.
 */
export function dropPlaceAt(point: DragPoint, spots: { places?: readonly DropPlace[]; dock?: readonly DropPlace[] | null; folders: readonly DropPlace[] }, screenHeight: number): string | null {
  'worklet';
  const { places, dock, folders } = spots;
  if (places) for (const place of places) if (inBox(point, place, 8)) return place.id;
  if (dock) {
    let nearest: string | null = null;
    let least: number = FOLDER_DOCK.reach.side;
    for (const item of dock) {
      const away = Math.abs(item.x + item.w / 2 - point.x);
      if (point.y > item.y - FOLDER_DOCK.reach.up && away < least) {
        least = away;
        nearest = item.id;
      }
    }
    if (nearest !== null || point.y > screenHeight - FOLDER_DOCK.deadZone) return nearest;
  }
  for (const folder of folders) if (inBox(point, folder, 5)) return folder.id;
  return null;
}

/** How the dock lays out this many folders: its gap, their full width, and whether they scroll. */
export function dockFit(count: number, screenWidth: number, inner: boolean): { gap: number; wide: number; many: boolean } {
  'worklet';
  const { inset, item, still } = FOLDER_DOCK;
  const across = (gap: number) => count * item.width + (count - 1) * gap;
  const rest = inner ? FOLDER_DOCK.innerGap : FOLDER_DOCK.gap;
  const many = count > still || across(rest) > screenWidth - inset.left - inset.right;
  const gap = many && !inner ? FOLDER_DOCK.scrollGap : rest;
  return { gap, wide: across(gap), many };
}

/** Where the dock's icons are on the screen, `rolled` px along. The dock sits `lift` px higher than its own inset (the phone's bottom edge). */
export function dockPlaces(ids: readonly string[], screen: { width: number; height: number }, opts: { rolled: number; inner: boolean; lift: number }): DropPlace[] {
  'worklet';
  const { inset, item, pad } = FOLDER_DOCK;
  const { gap, wide, many } = dockFit(ids.length, screen.width, opts.inner);
  const start = many ? inset.left + pad.scrollSide - opts.rolled : inset.left + (screen.width - inset.left - inset.right - wide) / 2;
  const y = screen.height - inset.bottom - opts.lift - pad.under - item.height;
  const out: DropPlace[] = [];
  for (let i = 0; i < ids.length; i++) out.push({ id: ids[i], x: start + i * (item.width + gap), y, w: item.width, h: item.height });
  return out;
}

/** The furthest a dock of this many folders rolls. */
export function dockRollMost(count: number, screenWidth: number, inner: boolean): number {
  'worklet';
  const { inset, pad } = FOLDER_DOCK;
  const { wide, many } = dockFit(count, screenWidth, inner);
  if (!many) return 0;
  return Math.max(0, wide + pad.scrollSide * 2 - (screenWidth - inset.left - inset.right));
}

/** The dock's folders: the one that suits the file best leads, the rest keep the page's order. */
export function dockOrder<T extends { id: string }>(folders: readonly T[], bestId: string | null | undefined): T[] {
  const best = folders.find((f) => f.id === bestId);
  return best ? [best, ...folders.filter((f) => f !== best)] : [...folders];
}

export interface FlightPlan {
  from: CarryPose;
  to: DragPoint;
  /** The paper's size for this folder, 1 for a folder drawn 76 px wide under a card. */
  size: number;
  arc: number;
  ms: number;
}

export interface FlightPose extends CarryPose {
  /** 0 the card, 1 a sheet of paper. */
  paper: number;
  /** How much of it shows, on its way into the bin. All of it without. */
  fade?: number;
}

/** A folder picture's box once it has opened by `grow`. */
export function openedBox(box: DragBox, grow: number): DragBox {
  'worklet';
  const k = 1 + grow;
  return { x: box.x - (box.w * grow) / 2, y: box.y - box.h * FOLDER_PIVOT.picture * grow, w: box.w * k, h: box.h * k };
}

/** The way from a card to the folder picture at `folder`. */
export function planFlight(from: CarryPose, folder: DragBox): FlightPlan {
  'worklet';
  const size = folder.w / 76 / (1 + FOLDER_OPEN.grow);
  const to = { x: folder.x + folder.w / 2, y: folder.y - 10 * size };
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const { ms, arc } = FOLDER_FLIGHT;
  return { from, to, size, arc: Math.min(arc.most, arc.base + far * arc.perPx), ms: clamp(ms.base + far * ms.perPx, ms.least, ms.most) };
}

/** Undo's way back out of the folder takes the same path, a little slower. */
export function flightBackMs(plan: FlightPlan): number {
  'worklet';
  const far = Math.hypot(plan.to.x - plan.from.x, plan.to.y - plan.from.y);
  return clamp(FOLDER_FLIGHT_BACK.base + far * FOLDER_FLIGHT_BACK.perPx, FOLDER_FLIGHT_BACK.least, FOLDER_FLIGHT_BACK.most);
}

/** Where the card is at `p` of its way (already eased by FOLDER_FLIGHT.bezier). */
export function flightAt(plan: FlightPlan, p: number): FlightPose {
  'worklet';
  const { from, to } = plan;
  const way = to.x >= from.x ? 1 : -1;
  return {
    x: mix(from.x, to.x, p),
    y: mix(from.y, to.y, p) - plan.arc * 4 * p * (1 - p),
    scale: mix(from.scale, 1, p),
    lean: mix(from.lean, 0, p) + way * FOLDER_FLIGHT.lean * Math.sin(Math.PI * p),
    paper: smoothStep(0.1, 0.82, p),
  };
}

/** How the card fades and shrinks to the paper as `paper` goes 0 to 1. */
export function paperLook(paper: number): { card: { opacity: number; x: number; y: number }; sheet: { opacity: number; scale: number } } {
  'worklet';
  return {
    card: { opacity: 1 - smoothStep(0.35, 0.8, paper), x: mix(1, 0.26, paper), y: mix(1, 0.9, paper) },
    sheet: { opacity: smoothStep(0.25, 0.6, paper), scale: mix(1.5, 1, paper) },
  };
}

/** The folder's gulp at `p` of its time: out and down, then back. */
export function gulpAt(p: number): { x: number; y: number } {
  'worklet';
  const { squash, squashAt } = FOLDER_FLIGHT;
  const share = p < squashAt ? p / squashAt : 1 - (p - squashAt) / (1 - squashAt);
  const s = clamp(share, 0, 1);
  return { x: mix(1, squash.x, s), y: mix(1, squash.y, s) };
}

/**
 * The folders a file picked up in `openId` can go to from the dock: the ones
 * inside the open folder, then the ones next to it. At the top, every top
 * folder. `bestId` leads, from wherever it is.
 */
export function dockFolders(folders: DocumentFolder[], openId: string | null, bestId: string | null): DocumentFolder[] {
  const inside = openId === MY_FILES_VIEW ? foldersInParent(folders, null) : foldersInParent(folders, openId);
  const open = folders.find((f) => f.id === openId);
  const beside = open ? foldersInParent(folders, open.parent_id ?? null).filter((f) => f.id !== open.id) : [];
  const parent = open?.parent_id ? folders.filter((f) => f.id === open.parent_id) : [];
  const near = [...inside, ...beside, ...parent];
  const best = folders.filter((f) => f.id === bestId && !near.includes(f));
  return dockOrder([...best, ...near], bestId);
}
