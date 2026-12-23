'use client';

// FLUX-217: the ONE swipe-action implementation, generalized out of what was
// groceries/swipeable-card.tsx. Configurable leading/trailing (right/left) swipe
// actions with swipe-vs-scroll gesture arbitration live here, once, for every
// row consumer (groceries, the Today hero, and future ones).

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { POP_PEEL_FOLD, SWIPE_INTENT, isPopTheme, popPeelFoldAt, popPeelLip, swipeIntent } from '@homeup/core';
import { usePopLook } from '@/hooks/use-pop-look';
import { cn } from '@/lib/utils';
import { tick } from '@/lib/haptics';
import { useTheme } from '@/components/theme-provider';
import { PeelLine, PeelSpring, PeelTray, peelShownWeb, type PeelCommand, type PeelCommandMove } from './peel-line';

const PF = POP_PEEL_FOLD;
/** Before the commands are laid out: where their far edges roughly are. */
const EDGES_GUESS = [72, 150];

export interface SwipeConfig {
  /** Background tint shown while dragging below the trigger threshold. */
  bg: string;
  /** Stronger background once past the trigger threshold (action will fire). */
  activeBg: string;
  /** Icon revealed behind the card. */
  icon: ReactNode;
  /** Short action label shown beside the icon (e.g. "Got it", "Uncheck"). */
  label?: string;
}

interface Props {
  children: ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  right?: SwipeConfig;
  left?: SwipeConfig;
  disabled?: boolean;
  /**
   * Pop only: the commands the peel line shows for each side, in the order
   * they land. The first one is what `onSwipeRight`/`onSwipeLeft` already
   * does, so give it only to add a second.
   */
  rightLine?: PeelCommand[];
  leftLine?: PeelCommand[];
}

/**
 * The one peel line that is open, anywhere. A line closes when another opens,
 * when the page scrolls, and when a tap lands on the row itself.
 */
let openLineNow: (() => void) | null = null;
export function closeOpenPeelLine(): void {
  const close = openLineNow;
  openLineNow = null;
  close?.();
}

const TRIGGER = SWIPE_INTENT.armPx; // px past which the action fires on release (one line for every theme)
const MAX = 200;     // px clamp

// Elements that own their own pointer interaction — swipe must not start on them.
const NO_SWIPE = 'button, input, textarea, select, a, label, [data-no-swipe]';

export function SwipeActions({ children, onSwipeRight, onSwipeLeft, right, left, disabled, rightLine, leftLine }: Props) {
  const [offset, setOffset] = useState(0);
  const { theme } = useTheme();
  const pop = isPopTheme(theme);
  const look = usePopLook();
  // The commands each side shows under the peel. The first is what the row
  // already does on a swipe; a second one keeps the line open for a tap.
  const lineRight = useMemo<PeelCommand[]>(
    () => rightLine ?? (right && onSwipeRight ? [{ label: right.label ?? 'Done', onPress: onSwipeRight, kind: 'done' }] : []),
    [rightLine, right, onSwipeRight]
  );
  const lineLeft = useMemo<PeelCommand[]>(
    () => leftLine ?? (left && onSwipeLeft ? [{ label: left.label ?? 'Later', onPress: onSwipeLeft, kind: 'more' }] : []),
    [leftLine, left, onSwipeLeft]
  );
  const peels = pop && (lineRight.length > 0 || lineLeft.length > 0);
  // Which commands finish the row: chosen, Done is stamped on the place while the rest of the sticker
  // peels off. Only a line that says so; a row's plain swipe closes and then acts.
  const stampRight = (rightLine ?? []).map((c) => c.kind === 'done');
  const stampLeft = (leftLine ?? []).map((c) => c.kind === 'done');

  // The peel (the mock's peelSet): the sticker stays where it is and a fold comes in from the pulled side.
  const fold = useRef(new PeelSpring(0)).current;
  const [side, setSide] = useState(0);
  const sideRef = useRef(0);
  const moves = useRef<PeelCommandMove[]>([]);
  const shown = useRef(0);
  /** The pull is long enough that a let-go does the first command. */
  const armed = useRef(false);
  const edges = useRef<number[]>([]);
  const boxes = useRef<{ x: number; width: number }[]>([]);
  const chosen = useRef(-1);
  const card = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const size = useRef({ w: 0, h: 0 });
  const [, setFrame] = useState(0);
  const raf = useRef<number | null>(null);
  const last = useRef(0);
  const run = useCallback(() => {
    if (raf.current != null) return;
    last.current = performance.now();
    const tickFrame = (now: number) => {
      const dt = Math.min(48, now - last.current);
      last.current = now;
      let busy = fold.step(dt);
      for (const m of moves.current) {
        if (m.t.step(dt)) busy = true;
        if (m.a.step(dt)) busy = true;
        if (m.stamp) {
          m.stamp.ms += dt;
          m.stamp.hop.step(dt);
          if (m.stamp.ms < PF.stampMs + PF.stampSettleMs) busy = true;
        }
      }
      if (chosen.current < 0) showFor(fold.x);
      setFrame((f) => f + 1);
      raf.current = busy ? requestAnimationFrame(tickFrame) : null;
    };
    raf.current = requestAnimationFrame(tickFrame);
    // showFor is stable (refs only).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => { if (raf.current != null) cancelAnimationFrame(raf.current); }, []);
  /** cmdsSet: the commands that show follow the fold. */
  const showFor = useCallback((f: number, feel = false, armTurned = false) => {
    const known = edges.current.length ? edges.current : EDGES_GUESS.slice(0, moves.current.length);
    const was = shown.current;
    const mask = peelShownWeb(f, known, was);
    if (mask === was && !armTurned) return;
    shown.current = mask;
    moves.current.forEach((m, i) => {
      const on = !!((mask >> i) & 1);
      if (on !== m.on) {
        m.on = on;
        m.t.go(on ? 1 : 0, on ? PF.cmdIn : PF.cmdOut, m.t.v);
      }
      const arms = mask === 1 && i === 0 && armed.current;
      if ((m.a.to === 1) !== arms) m.a.go(arms ? 1 : 0, PF.cmdArm, m.a.v);
    });
    // The first command only shows what is coming: its click is the arming one.
    if (feel && mask > was && mask !== 1) tick();
    run();
  }, [run]);
  const startSide = useCallback((d: number) => {
    sideRef.current = d;
    setSide(d);
    const count = d > 0 ? lineRight.length : d < 0 ? lineLeft.length : 0;
    moves.current = Array.from({ length: count }, () => ({ t: new PeelSpring(0), a: new PeelSpring(0), on: false, stamp: null }));
    shown.current = 0;
    armed.current = false;
    edges.current = [];
    boxes.current = [];
    chosen.current = -1;
    fold.set(0);
  }, [fold, lineLeft.length, lineRight.length]);
  const noteBox = useCallback((at: number, x: number, width: number) => {
    boxes.current[at] = { x, width };
    const n = moves.current.length;
    const all = Array.from({ length: n }, (_, i) => boxes.current[i]);
    const w = size.current.w;
    if (!n || all.some((b) => !b) || !w) return;
    const fromLeft = sideRef.current > 0;
    edges.current = all.map((b) => (fromLeft ? b.x + b.width : w - b.x));
  }, []);
  const lineEnd = () => Math.max(...(edges.current.length ? edges.current : EDGES_GUESS.slice(0, Math.max(1, moves.current.length)))) + PF.linePx;

  /** Which side's line is open for a tap, if any. */
  const [openSide, setOpenSide] = useState<'right' | 'left' | null>(null);
  const closeRef = useRef<() => void>(() => {});
  const backDown = useCallback((v = 0, then?: () => void) => {
    fold.go(0, PF.back, v, (finished) => {
      // A new touch can cut the spring short: a chosen command still runs.
      if (finished) startSide(0);
      then?.();
    });
    run();
  }, [fold, run, startSide]);
  const closeLine = useCallback(() => {
    if (openLineNow === closeRef.current) openLineNow = null;
    setOpenSide(null);
    if (chosen.current < 0 && sideRef.current) backDown();
    setOffset(0);
  }, [backDown]);
  closeRef.current = closeLine;
  const openLine = useCallback((d: number) => {
    closeOpenPeelLine();
    openLineNow = closeRef.current;
    setOpenSide(d > 0 ? 'right' : 'left');
  }, []);
  // A line that is open goes away when the page moves under it.
  useEffect(() => {
    if (!openSide) return;
    const close = () => closeLine();
    window.addEventListener('scroll', close, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', close, { capture: true });
  }, [openSide, closeLine]);
  useEffect(() => () => { if (openLineNow === closeRef.current) openLineNow = null; }, []);
  // A touch anywhere else on the page puts an open line away, and does nothing more (the mock's
  // page pointerdown). The click that ends that touch is eaten before it reaches what was under it.
  useEffect(() => {
    if (!openSide) return;
    const eat = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const down = (e: PointerEvent) => {
      if (root.current && e.target instanceof Node && root.current.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      window.addEventListener('click', eat, { capture: true, once: true });
      // A touch that never clicks (a drag) must not leave the next real click eaten.
      setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 600);
      closeLine();
    };
    window.addEventListener('pointerdown', down, { capture: true });
    return () => window.removeEventListener('pointerdown', down, { capture: true });
  }, [openSide, closeLine]);

  const hitTimer = useRef<number | null>(null);
  const giveUpTimer = useRef<number | null>(null);
  const clearTimers = useCallback(() => {
    if (hitTimer.current != null) window.clearTimeout(hitTimer.current);
    if (giveUpTimer.current != null) window.clearTimeout(giveUpTimer.current);
    hitTimer.current = giveUpTimer.current = null;
  }, []);
  useEffect(() => clearTimers, [clearTimers]);
  const fireAt = useCallback((d: number, at: number) => {
    const line = d > 0 ? lineRight : lineLeft;
    if (at === 0 && !line[0]) (d > 0 ? onSwipeRight : onSwipeLeft)?.();
    else line[at]?.onPress();
  }, [lineLeft, lineRight, onSwipeLeft, onSwipeRight]);
  /** swipeDo: Done peels the rest off and is stamped on the place; every other command closes first, then acts. */
  const lastTapAt = useRef(0);
  const choose = useCallback((at: number, vd = 0, pulled = false) => {
    const d = sideRef.current;
    if (!d || chosen.current >= 0) return;
    // A fast second tap lands before the line is drawn shut: one tap, one command.
    const now = Date.now();
    if (!pulled && now - lastTapAt.current < 500) return;
    lastTapAt.current = now;
    if (openLineNow === closeRef.current) openLineNow = null;
    setOpenSide(null);
    const stamps = d > 0 ? stampRight[at] : stampLeft[at];
    if (!stamps) return backDown(0, () => fireAt(d, at));
    chosen.current = at;
    const m = moves.current[at];
    moves.current.forEach((o, i) => { if (i !== at) o.t.go(0, PF.cmdOut, o.t.v); });
    const far = size.current.w + PF.offPastPx;
    fold.go(far, PF.off, Math.min(Math.max(vd, 0), 9 * (far - fold.x)));
    if (m) {
      const b = boxes.current[at];
      const x1 = b ? size.current.w / 2 - (b.x + b.width / 2) : 0;
      const hop = new PeelSpring(0);
      hop.go(x1, PF.stampHop);
      m.stamp = { ms: 0, hop, s0: 1 + PF.armGrow * m.a.x, r0: 0 };
      const rot = PF.cmdTiltDeg[at % PF.cmdTiltDeg.length];
      m.stamp.r0 = rot * 0.35 + (PF.armTiltDeg - rot * 0.35) * m.a.x;
    }
    run();
    // The hit: the count goes, and the line's work is done.
    clearTimers();
    hitTimer.current = window.setTimeout(() => {
      hitTimer.current = null;
      fireAt(d, at);
      // Still here long after: the finish did not take, so the sticker comes back down (as on the phone).
      giveUpTimer.current = window.setTimeout(() => {
        giveUpTimer.current = null;
        chosen.current = -1;
        backDown();
      }, PF.giveUpMs);
    }, PF.stampMs);
  }, [backDown, clearTimers, fireAt, fold, run, stampLeft, stampRight]);
  const vx = useRef({ x: 0, t: 0, v: 0 });

  const startX = useRef<number | null>(null);
  const startY = useRef(0);
  const isSwiping = useRef(false);
  const didSwipe = useRef(false);
  const crossedTrigger = useRef(false);

  const clamp = (v: number) => Math.max(-MAX, Math.min(MAX, v));

  const onPointerDown = (e: React.PointerEvent) => {
    // A new press: the last drag may have ended with no click (touch), and must not eat this one.
    didSwipe.current = false;
    if (disabled) return;
    // A right-click is the row's context menu, not a swipe: capturing the
    // pointer here would retarget the contextmenu event to this wrapper,
    // past the row that handles it.
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest(NO_SWIPE)) return; // let the control handle it
    startX.current = e.clientX;
    startY.current = e.clientY;
    isSwiping.current = false;
    crossedTrigger.current = false;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (startX.current === null) return;
    // Without a capture yet, a mouse released off the row never sent its
    // pointerup here: a move with no button down ends that press.
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      startX.current = null;
      return;
    }
    const dx = e.clientX - startX.current;
    const intent = isSwiping.current ? 'swipe' : swipeIntent(dx, e.clientY - startY.current);
    if (intent === 'scroll') {
      // More up or down than sideways: it stays the page's scroll until the finger lifts (HOUP-1163).
      // A mouse still clicks where it is let go: that click belongs to the drag, not to the row.
      startX.current = null;
      didSwipe.current = true;
      return;
    }
    if (!isSwiping.current && intent === 'swipe') {
      isSwiping.current = true;
      armed.current = false;
      // Capture only once it is a swipe. A capture from the press itself
      // sends the release to this wrapper, so the browser fires the click
      // on the wrapper instead of the row, and a plain mouse click on a
      // row (open its checklist, open an event) did nothing.
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (!isSwiping.current) return;
    e.preventDefault();
    if (peels) {
      if (chosen.current >= 0) return;
      const d = dx > 0 ? (lineRight.length ? 1 : 0) : dx < 0 ? (lineLeft.length ? -1 : 0) : 0;
      if (d !== sideRef.current) {
        // Pulled across to the other side: that side starts from nothing.
        startSide(d);
        if (!d) return;
      }
      if (card.current) size.current = { w: card.current.offsetWidth, h: card.current.offsetHeight };
      const known = edges.current.length ? edges.current : EDGES_GUESS.slice(0, moves.current.length);
      fold.set(popPeelFoldAt(Math.abs(dx), known.map((x) => x + PF.landPx), lineEnd()));
      const arm = Math.abs(dx) >= PF.armPx;
      const armTurned = arm !== armed.current;
      armed.current = arm;
      if (armTurned && arm) tick();
      showFor(fold.x, true, armTurned);
      const now = performance.now();
      const was = vx.current;
      if (now > was.t) vx.current = { x: e.clientX, t: now, v: ((e.clientX - was.x) / (now - was.t)) * 1000 };
      setFrame((f) => f + 1);
      return;
    }
    // Only allow directions that have a handler.
    const next = dx > 0 ? (onSwipeRight ? dx : 0) : (onSwipeLeft ? dx : 0);
    // Hearth §9: a tick right as the drag crosses the trigger threshold — the
    // detent that tells you the release will fire the action. Re-arms if the
    // drag retreats back below the threshold, so re-crossing ticks again.
    const past = Math.abs(next) >= TRIGGER;
    if (past && !crossedTrigger.current) tick();
    crossedTrigger.current = past;
    setOffset(clamp(next));
  };

  /** `cancelled`: the browser took the touch away (its own scroll or back move), so nothing is chosen. */
  const release = (e: React.PointerEvent, cancelled: boolean) => {
    if (startX.current === null) return;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* noop */ }
    startX.current = null;
    didSwipe.current = isSwiping.current;
    const o = offset;
    if (peels) {
      const d = sideRef.current;
      if (!d || chosen.current >= 0) return;
      const f = fold.x;
      const mask = shown.current;
      let n = 0;
      for (let k = 0; k < 4; k++) n += (mask >> k) & 1;
      const vd = (performance.now() - vx.current.t < 100 ? vx.current.v : 0) * d;
      // One command showing, and armed: let go and it is done.
      if (!cancelled && n < 2 && armed.current) return choose(0, vd, true);
      // Two showing: the line stays open, for a tap.
      if (!cancelled && n >= 2) {
        const line = lineEnd();
        const span = Math.max(1, Math.abs(line - f));
        fold.go(line, PF.park, Math.min(Math.max(vd, -8 * span), 8 * span));
        run();
        openLine(d);
        return;
      }
      // Nothing chosen: the sticker goes back down onto its place.
      backDown(f > 1 ? Math.min(Math.max(-vd, -8 * f), 8 * f) : 0);
      return;
    }
    if (!cancelled && o >= TRIGGER) onSwipeRight?.();
    else if (!cancelled && o <= -TRIGGER) onSwipeLeft?.();
    setOffset(0);
  };

  // Suppress the click that follows a swipe (so tapping name-edit etc. doesn't fire).
  const onClickCapture = (e: React.MouseEvent) => {
    if (didSwipe.current) {
      // The click that ends the pull itself: swallow it and leave the line as
      // the pull left it.
      e.preventDefault();
      e.stopPropagation();
      didSwipe.current = false;
      return;
    }
    // While a line is open, a tap on the row only puts it away (Hearth 8.2).
    if (openSide !== null) {
      e.preventDefault();
      e.stopPropagation();
      closeLine();
    }
  };

  const abs = Math.abs(offset);
  const active = abs >= TRIGGER;
  const cfg = offset > 0 ? right : offset < 0 ? left : undefined;

  // The fold, as the mock's peelSet draws it: what is behind the fold line is clipped away, and a
  // strip of the sticker's back lies folded over in front of it.
  const f = peels ? fold.x : 0;
  const { w, h } = size.current;
  let clipPath: string | undefined;
  let lip = '';
  if (peels && side && f >= 0.5 && w > 0 && h > 0) {
    const sl = PF.leanPx + PF.leanExtraPx * (1 - Math.min(1, Math.max(0, f / PF.leanOverPx)));
    const tx = f + sl - 6;
    const nx = h / Math.hypot(h, 2 * sl);
    const e = 1.25 / nx;
    const xAt = (y: number) => tx - (2 * sl * y) / h;
    const pts = [[xAt(-14) - e, -14], [w + 14, -14], [w + 14, h + 14], [xAt(h + 14) - e, h + 14]];
    clipPath = `polygon(${pts.map((pt) => `${(side > 0 ? pt[0] : w - pt[0]).toFixed(1)}px ${pt[1].toFixed(1)}px`).join(',')})`;
    lip = popPeelLip(f, w, h, side);
  }
  const lineSide = side > 0 ? lineRight : lineLeft;

  return (
    // data-swiping: a Pop row sticker that was pressed comes up at once when it is pulled (Hearth 8.2).
    <div
      ref={root}
      className={cn('relative rounded-2xl', peels ? 'overflow-visible' : 'overflow-hidden')}
      data-swiping={offset !== 0 || (peels && side !== 0) ? '' : undefined}
    >
      {/* Pop: the hatched place under the sticker. */}
      {peels && side !== 0 && <PeelTray look={look} />}
      {/* Background action layer */}
      {!peels && abs > 0 && cfg && (
        <div
          className={cn(
            'absolute inset-0 flex items-center rounded-2xl transition-colors duration-[var(--motion-base)] ease-[var(--motion-ease-out)]',
            active ? cfg.activeBg : cfg.bg,
            offset > 0 ? 'justify-start pl-4' : 'justify-end pr-4'
          )}
          role={cfg.label ? 'status' : undefined}
          aria-label={cfg.label}
        >
          <span
            className={cn(
              'flex items-center gap-2 text-white font-semibold text-sm transition-all duration-[var(--motion-base)] ease-[var(--motion-ease-out)]',
              active ? 'opacity-100 scale-105' : 'opacity-70 scale-100'
            )}
          >
            <span aria-hidden="true">{cfg.icon}</span>
            {cfg.label && <span className="whitespace-nowrap tracking-tight">{cfg.label}</span>}
          </span>
        </div>
      )}

      {/* The card: it slides on a plain swipe; under Pop it stays where it is and folds. */}
      <div
        ref={card}
        style={
          peels
            ? { clipPath }
            : {
                transform: `translateX(${offset}px)`,
                transition: startX.current ? 'none' : 'transform var(--motion-base) var(--motion-ease-out)',
              }
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => release(e, false)}
        onPointerCancel={(e) => release(e, true)}
        onClickCapture={onClickCapture}
        className="touch-pan-y relative z-10 select-none [-webkit-touch-callout:none]"
      >
        {children}
      </div>
      {lip && (
        <svg aria-hidden className="pointer-events-none absolute left-0 top-0 z-[15] overflow-visible" width={w} height={h}>
          <path d={lip} fill={look.lipShade} transform={`translate(${PF.lipShadow[0]},${PF.lipShadow[1]})`} />
          <path d={lip} fill={look.flap} stroke={look.ink} strokeWidth={2.5} strokeLinejoin="round" />
        </svg>
      )}
      {peels && side !== 0 && (
        <PeelLine
          key={side}
          commands={lineSide}
          moves={moves.current}
          fromLeft={side > 0}
          look={look}
          open={openSide !== null}
          onChoose={(at) => choose(at)}
          onBox={noteBox}
        />
      )}
    </div>
  );
}
