'use client';

// FLUX-217: the ONE swipe-action implementation, generalized out of what was
// groceries/swipeable-card.tsx. Configurable leading/trailing (right/left) swipe
// actions with swipe-vs-scroll gesture arbitration live here, once, for every
// row consumer (groceries, the Today hero, and future ones).

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { POP_PEEL, isPopTheme } from '@homeup/core';
import { cn } from '@/lib/utils';
import { tick } from '@/lib/haptics';
import { useTheme } from '@/components/theme-provider';
import { PeelLine, type PeelCommand } from './peel-line';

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

const START = 8;     // px of movement before a gesture is treated as a swipe
const TRIGGER = 72;  // px past which the action fires on release
const MAX = 200;     // px clamp

// Elements that own their own pointer interaction — swipe must not start on them.
const NO_SWIPE = 'button, input, textarea, select, a, label, [data-no-swipe]';

export function SwipeActions({ children, onSwipeRight, onSwipeLeft, right, left, disabled, rightLine, leftLine }: Props) {
  const [offset, setOffset] = useState(0);
  const { theme } = useTheme();
  const pop = isPopTheme(theme);
  const night = theme === 'pop-night';
  // The commands each side shows under the peel. The first is what the row
  // already does on a swipe; a second one keeps the line open for a tap.
  const lineRight = useMemo<PeelCommand[]>(
    () => rightLine ?? (right && onSwipeRight ? [{ label: right.label ?? 'Done', onPress: onSwipeRight, tone: 'go' }] : []),
    [rightLine, right, onSwipeRight]
  );
  const lineLeft = useMemo<PeelCommand[]>(
    () => leftLine ?? (left && onSwipeLeft ? [{ label: left.label ?? 'Later', onPress: onSwipeLeft, tone: 'stop' }] : []),
    [leftLine, left, onSwipeLeft]
  );
  const peels = pop && (lineRight.length > 0 || lineLeft.length > 0);
  /** Which side's line is open for a tap, if any. */
  const [openSide, setOpenSide] = useState<'right' | 'left' | null>(null);
  const closeRef = useRef<() => void>(() => {});
  const closeLine = useCallback(() => {
    if (openLineNow === closeRef.current) openLineNow = null;
    setOpenSide(null);
    setOffset(0);
  }, []);
  closeRef.current = closeLine;
  /** The open side's commands, measured: an open line rests clear of all of them. */
  const lineWidth = useRef(0);
  const noteLineWidth = useCallback((width: number) => {
    lineWidth.current = width;
  }, []);
  const openLine = useCallback((side: 'right' | 'left', at: number) => {
    closeOpenPeelLine();
    openLineNow = closeRef.current;
    setOpenSide(side);
    const to = Math.sign(at) * Math.min(POP_PEEL.maxPx, Math.max(Math.abs(at), lineWidth.current + POP_PEEL.openGapPx));
    setOffset(to);
  }, []);
  // A line that is open goes away when the page moves under it.
  useEffect(() => {
    if (!openSide) return;
    const close = () => closeLine();
    window.addEventListener('scroll', close, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', close, { capture: true });
  }, [openSide, closeLine]);
  useEffect(() => () => { if (openLineNow === closeRef.current) openLineNow = null; }, []);
  const withClose = useCallback(
    (commands: PeelCommand[]) => commands.map((c) => ({ ...c, onPress: () => { closeRef.current(); c.onPress(); } })),
    []
  );
  const startX = useRef<number | null>(null);
  const isSwiping = useRef(false);
  const didSwipe = useRef(false);
  const crossedTrigger = useRef(false);

  const clamp = (v: number) => Math.max(-MAX, Math.min(MAX, v));

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    // A right-click is the row's context menu, not a swipe: capturing the
    // pointer here would retarget the contextmenu event to this wrapper,
    // past the row that handles it.
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest(NO_SWIPE)) return; // let the control handle it
    startX.current = e.clientX;
    isSwiping.current = false;
    didSwipe.current = false;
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
    if (!isSwiping.current && Math.abs(dx) > START) {
      isSwiping.current = true;
      // Capture only once it is a swipe. A capture from the press itself
      // sends the release to this wrapper, so the browser fires the click
      // on the wrapper instead of the row, and a plain mouse click on a
      // row (open its checklist, open an event) did nothing.
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (!isSwiping.current) return;
    e.preventDefault();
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

  const onPointerUp = (e: React.PointerEvent) => {
    if (startX.current === null) return;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* noop */ }
    startX.current = null;
    didSwipe.current = isSwiping.current;
    const o = offset;
    if (peels) {
      // One sticker showing is armed: let go and it is done in one move. Two
      // showing and the line stays open, for a tap. A sticker lands a lead
      // ahead of the finger, so what is armed is what can be seen.
      const line = o > 0 ? lineRight.length : lineLeft.length;
      const shown = Math.min(line, Math.floor((Math.abs(o) + POP_PEEL.leadPx) / POP_PEEL.stepPx));
      if (shown >= 2) {
        openLine(o > 0 ? 'right' : 'left', (o > 0 ? 1 : -1) * (POP_PEEL.stepPx * 2 - POP_PEEL.leadPx));
        return;
      }
      if (shown === 1) {
        if (o > 0) (lineRight[0] ?? { onPress: () => onSwipeRight?.() }).onPress();
        else (lineLeft[0] ?? { onPress: () => onSwipeLeft?.() }).onPress();
      }
      setOffset(0);
      return;
    }
    if (o >= TRIGGER) onSwipeRight?.();
    else if (o <= -TRIGGER) onSwipeLeft?.();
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

  return (
    // data-swiping: a Pop row sticker that was pressed comes up at once when it is pulled (Hearth 8.2).
    <div className="relative overflow-hidden rounded-2xl" data-swiping={offset !== 0 ? '' : undefined}>
      {/* Pop: the hatched tray with this side's commands on it. */}
      {peels && (offset !== 0 || openSide !== null) && (
        <PeelLine
          pull={offset}
          commands={withClose(offset >= 0 ? lineRight : lineLeft)}
          fromLeft={offset >= 0}
          night={night}
          open={openSide !== null}
          onWidth={noteLineWidth}
        />
      )}
      {/* Background action layer */}
      {!peels && abs > START && cfg && (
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

      {/* Sliding card */}
      <div
        style={{
          transform: `translateX(${offset}px)${peels ? ` rotate(${Math.max(-1, Math.min(1, offset / POP_PEEL.stepPx)) * POP_PEEL.foldDeg * 0.18}deg)` : ''}`,
          // The pulled side lifts, so the row turns about the other edge.
          transformOrigin: peels ? (offset > 0 ? 'right center' : 'left center') : undefined,
          transition: startX.current
            ? 'none'
            : peels
              ? 'transform var(--pop-spring-ms,330ms) var(--pop-spring,ease-out)'
              : 'transform var(--motion-base) var(--motion-ease-out)',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={onClickCapture}
        className="touch-pan-y relative z-10 select-none [-webkit-touch-callout:none]"
      >
        {children}
      </div>
    </div>
  );
}
