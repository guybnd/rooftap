'use client';

// Hold a target to look inside (HOUP-1135, HOUP-1196, Guy's pick x3 of Dec 23
// 2026): it opens and up to four of the things in it fan out over the dimmed
// page. Slide onto one and let go to open it. Let go anywhere else and they stay
// (HOUP-1199): a tap opens one, a drag takes one out or takes the target itself,
// and a tap beside them folds them back in. The numbers are the pick page's own.
// Each app only draws them (ui and web `LookInside`), and a page says what is in it.
import { useSyncExternalStore } from 'react';
import { popSpring } from '../pop-motion';
import type { DragBox } from './carry';
import type { CarryFace, CarryTarget } from './carry-store';

export const LOOK_INSIDE = {
  shown: 4,
  card: { width: 196, height: 46 },
  /** From one card to the next, and from the target to the first, above it or below it. */
  step: 52,
  above: 54,
  below: 18,
  /** Each card's lean in degrees, and how far it stands to the side for one degree. */
  leans: [-2.2, 1.6, -1.2, 2] as const,
  sidePerLean: 3,
  /** From the sides of the screen, and from the top of what is free. */
  inset: 10,
  staggerMs: 38,
  in: popSpring(0.85, 0.6),
  out: popSpring(0.6, 1),
  /** A card leaves the target this small. */
  from: 0.2,
  scrim: { light: 'rgba(22,22,22,0.4)', dark: 'rgba(4,0,10,0.62)', opacity: 0.75, inMs: 160, outMs: 200 },
  /** All of it is gone this long after it starts to close. */
  goneMs: 640,
  /** Less than this is a finger that rests or taps. More slides onto a card, or drags what it landed on. */
  slidePx: 14,
  /** The card under the finger: how much bigger, and how strong its tint. */
  under: { grow: 0.05, tint: 0.16, ms: 120 },
} as const;

/** Where the cards come out of, and where the middle of each one stands. */
export interface PeekFan {
  from: { x: number; y: number };
  to: { x: number; y: number; lean: number }[];
}

/** The fan over a target's picture, or under it when there is no room above. `top` is where the screen is free from. */
export function peekFan(picture: DragBox, count: number, screen: { width: number; top: number }): PeekFan {
  const { card, inset, step, above, below, leans, sidePerLean } = LOOK_INSIDE;
  const x = picture.x + picture.w / 2;
  const half = card.width / 2 + inset;
  const middle = Math.min(screen.width - half, Math.max(half, x));
  const under = picture.y - above - (count - 1) * step < screen.top + inset;
  const to = Array.from({ length: count }, (_, i) => {
    const lean = leans[i % leans.length];
    const y = under ? picture.y + picture.h + below + i * step : picture.y - above - i * step;
    return { x: middle + lean * sidePerLean, y: y + card.height / 2, lean };
  });
  return { from: { x, y: picture.y + picture.h / 2 }, to };
}

/** One card on its way out of the target: `v` is its spring, 0 in the target and 1 in its place. */
export function peekPose(from: PeekFan['from'], to: PeekFan['to'][number], v: number): { x: number; y: number; lean: number; scale: number; opacity: number } {
  'worklet';
  const { from: small } = LOOK_INSIDE;
  return { x: from.x + (to.x - from.x) * v, y: from.y + (to.y - from.y) * v, lean: to.lean * v, scale: small + (1 - small) * v, opacity: Math.min(1, Math.max(0, v * 3)) };
}

const inBox = (box: DragBox, x: number, y: number) => {
  'worklet';
  return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
};

/** What is under a point while a target is open: a card of the fan by its number, the target itself, or neither. The cards lie on top, and there is no gap from one to the next. */
export function peekPartAt(to: PeekFan['to'], target: DragBox, x: number, y: number): number | 'target' | null {
  'worklet';
  const { card, step } = LOOK_INSIDE;
  const at = to.findIndex((c) => inBox({ x: c.x - card.width / 2, y: c.y - step / 2, w: card.width, h: step }, x, y));
  if (at >= 0) return at;
  return inBox(target, x, y) ? 'target' : null;
}

/** What is shown now. */
export interface LookInsideSession {
  id: number;
  target: CarryTarget;
  picture: DragBox;
  /** All of the target on the page: a drag that starts here takes the target. */
  card: DragBox;
  /** The target's own key. */
  key: string;
  /** What is in it, the first one nearest the target. */
  items: Omit<CarryFace, 'sheet'>[];
  /** What the one card says when there is nothing in it ("Empty", "2 folders"). */
  line: string;
  fan: PeekFan;
  /** The finger is up and nothing was picked yet: the cards wait for a tap or a drag. */
  waits: boolean;
  /** `back`: everything goes back in. `taken`: the target itself was picked up. */
  away: 'back' | 'taken' | null;
  /** The one that was taken out: it is in the hand now, and the others go back in. */
  out: string | null;
}

export function createLookInsideStore() {
  let session: LookInsideSession | null = null;
  let run = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const set = (next: LookInsideSession | null) => {
    session = next;
    listeners.forEach((l) => l());
  };
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const get = () => session;
  return {
    session: get,
    open(next: Omit<LookInsideSession, 'id' | 'waits' | 'away' | 'out'>): void {
      stop();
      set({ ...next, id: ++run, waits: false, away: null, out: null });
    },
    /** The finger is up with nothing picked: it stays open. */
    wait(): void {
      if (session && !session.away) set({ ...session, waits: true });
    },
    /** Folds it back in, or `now` with no motion. `out` is the thing that was taken out of it. False when nothing is open. */
    close(how: 'back' | 'taken' | 'now' = 'back', out: string | null = null): boolean {
      if (!session || session.away) return false;
      stop();
      if (how === 'now') set(null);
      else {
        set({ ...session, waits: false, away: how, out });
        timer = setTimeout(() => set(null), LOOK_INSIDE.goneMs);
      }
      return true;
    },
    useSession: () => useSyncExternalStore(subscribe, get, () => null),
  };
}

/** The target that is held open now. A page shows one at a time. */
export const lookInside = createLookInsideStore();
