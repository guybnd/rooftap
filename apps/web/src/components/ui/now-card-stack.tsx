'use client';

// Pop (Hearth 8.2; Guy's picks "stack" and "stamp", 2026-12-07): Home's big
// card is the top of a stack of stickers. Web twin of packages/ui's
// now-card-stack.tsx, with the same numbers (core POP_STACK and
// POP_CARD_STAMP) and the same model:
//
// - Every card and edge piece has a rank that counts along the queue. One
//   number, `pos`, says which rank is on top, and a card sits `rank - pos`
//   steps down the stack. So a render in the middle of a move never jumps.
// - The cards under the top one show an edge each, where a lone card has its
//   hard drop. Flick the top card away and it goes to the back; pull the
//   other way and the card before comes back on top.
// - Finishing: the slide lands, Done is stamped on the card, and at the hit
//   the item is finished (so Home's count rolls with it) and ink flies off.
//   Then a corner lifts, the card flies off, and the next one pops up.
//
// The phone drives this with Reanimated. Here the stack's own moves are CSS
// transitions on the spring tokens (`--pop-spring`, `--pop-stack-step`), and
// a card that leaves is animated with the Web Animations API, which the
// pager already uses for a card arriving.
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type Ref } from 'react';
import { POP_CARD_STAMP, POP_STACK, VAPOR, nowQueueIndex, nowStackRankIds, nowStackSteps, popTile, sectionHue, type NowCardLink } from '@homeup/core';
import { ChevronLeft, ChevronRight } from "@/components/ui/icons";
import { cn } from '@/lib/utils';
import { prefersReducedMotion } from './slide-to-complete';
import { DoneStamp } from '@/components/done-stamp';
import { NowCardFrame, PagerButton, type NowCardPagerHandle, type NowCardPagerItem, type NowCardProps, type NowStackPos } from './now-card';

/** A card's step down the stack: where its hard drop would be. */
const DAY_STEP = { dx: 5, dy: 6 };
const NIGHT_STEP = { dx: 6, dy: 7 };
/** The flicked card is past the edge by now, so the stack can take the next touch. */
const FLICK_COMMIT_MS = 260;
/** The card that comes back has landed. */
const BACK_COMMIT_MS = 300;
/** How far a pointer travels before it counts as a sideways drag and not the page's scroll. */
const INTENT_PX = 10;
const FLICK_MS = 250;
const LIFT_EASE = 'cubic-bezier(.16,1,.3,1)';
const FLY_EASE = 'cubic-bezier(.4,0,1,1)';

type Drag = { pointerId: number; x: number; y: number; t: number; dragging: boolean };

function colours(sectionId: string, night: boolean) {
  const tile = popTile(sectionHue(sectionId), night);
  return { fill: tile.cardFill, shade: tile.cardShadow };
}

export function NowCardStack({
  items,
  className,
  finishAs,
  night,
  fill: cardFill,
  onTop,
  handle,
  link,
}: {
  items: NowCardPagerItem[];
  className?: string;
  finishAs?: NowCardProps['finishAs'];
  night: boolean;
  /** Every card in this colour (Home's card under the today bar, HOUP-884), and no dots row under it. */
  fill?: string | null;
  onTop?: (id: string | null, index: number, count: number) => void;
  handle?: Ref<NowCardPagerHandle>;
  link?: NowCardLink<NowStackPos> | null;
}) {
  const step = night ? NIGHT_STEP : DAY_STEP;
  // Which item the person flicked to (null follows the head) and where it was.
  const [anchor, setAnchor] = useState<{ id: string | null; index: number }>({ id: null, index: 0 });
  // The rank on top. It only counts: a flick adds one, a pull back takes one.
  const [rank, setRank] = useState(0);
  // Where the stack is between ranks: whole at rest, a fraction under the finger.
  const [pos, setPos] = useState(0);
  // The finished card, kept while it is stamped and peels off.
  const [leaving, setLeaving] = useState<{ item: NowCardPagerItem; at: number; count: number } | null>(null);
  // The card before, while a pull brings it back.
  const [incoming, setIncoming] = useState<NowCardPagerItem | null>(null);
  const [inX, setInX] = useState<number | null>(null);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [hit, setHit] = useState(0);

  const base = leaving ? items.filter((item) => item.id !== leaving.item.id) : items;
  const n = base.length;
  const ids = base.map((item) => item.id);
  const index = leaving ? (n ? leaving.at % n : 0) : nowQueueIndex(ids, anchor.id, anchor.index);
  const at = (k: number) => base[(((index + k) % n) + n) % n];
  const total = n + (leaving ? 1 : 0);
  const depth = Math.max(0, Math.min(POP_STACK.depth, total - 1));
  const lead = leaving ? 1 : 0;
  const topItem = leaving ? leaving.item : n ? at(0) : null;
  const nextItem = leaving ? (n ? at(0) : null) : n > 1 ? at(1) : null;

  const boxRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLDivElement>(null);
  const outRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const run = useRef<{ timers: ReturnType<typeof setTimeout>[]; owed: NowCardPagerItem | null }>({ timers: [], owed: null });
  const later = useCallback((fn: () => void, ms: number) => {
    run.current.timers.push(setTimeout(fn, prefersReducedMotion() ? 0 : ms));
  }, []);
  // Latest values for the callbacks that timers call later.
  const now = useRef({ rank, index, n, ids, base, leaving, total });
  now.current = { rank, index, n, ids, base, leaving, total };

  // Leaving mid-celebration still finishes the item.
  useEffect(() => {
    const box = run.current;
    return () => {
      box.timers.forEach(clearTimeout);
      const owed = box.owed;
      box.owed = null;
      owed?.onComplete?.();
    };
  }, []);

  // The stack is as tall as the card on top, also as it opens or reflows.
  // While a card is being stamped and flying off, the card under it already
  // shows its own content, so the stack makes room for that one instead. It
  // only grows then: nothing under the stack may jump up while the stamp is
  // still on screen.
  useLayoutEffect(() => {
    const el = leaving ? nextRef.current : topRef.current;
    if (!el) return;
    // A waiting card is absolute and inset-0, so its own box is the stack's
    // height: the card inside it is what to measure.
    const read = () => {
      const card = leaving ? ((el.firstElementChild as HTMLElement | null) ?? el) : el;
      setHeight((was) => (leaving ? Math.max(was ?? 0, card.offsetHeight) : card.offsetHeight));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [topItem?.id, nextItem?.id, expandedId, leaving]);

  const anchorAt = (to: number, list: string[]) => ({ id: to === 0 ? null : (list[to] ?? null), index: to });

  /** The move is over: the stack is one card on (1) or back (-1). */
  const settle = useCallback((dir: 1 | -1) => {
    const { rank: was, index: from, n: count, ids: list } = now.current;
    if (count < 1) return;
    const to = (((from + dir) % count) + count) % count;
    setRank(was + dir);
    setPos(was + dir);
    setAnchor(anchorAt(to, list));
    setExpandedId(null);
    setBusy(false);
    setDragX(0);
    setIncoming(null);
    setInX(null);
  }, []);

  // ── The flick ──────────────────────────────────────────────────────────
  const width = () => boxRef.current?.clientWidth ?? 0;
  const live = !busy && !leaving;

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!live || total < 1 || !e.isPrimary) return;
    drag.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dragging: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.dragging) {
      if (Math.abs(dy) > INTENT_PX && Math.abs(dy) >= Math.abs(dx)) {
        drag.current = null; // a vertical drag: the page's scroll
        return;
      }
      if (Math.abs(dx) < INTENT_PX) return;
      d.dragging = true;
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (n < 2) {
      setDragX(dx * POP_STACK.loneGive);
      return;
    }
    if (dx <= 0) {
      setDragX(dx);
      setPos(rank + Math.min(1, -dx / POP_STACK.dragSpan) * POP_STACK.dragShare);
      return;
    }
    // The other way: the card before comes in from the left, over the stack.
    if (!incoming) setIncoming(base[(((index - 1) % n) + n) % n]);
    setInX(Math.min(0, -(width() + POP_STACK.backLead) + dx * POP_STACK.backGain));
    setDragX(dx * POP_STACK.backGive);
    setPos(rank - Math.min(1, dx / POP_STACK.backSpan) * POP_STACK.backShare);
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (!d.dragging) return;
    setDragging(false);
    // The click that follows a drag is not a tap on the card.
    swallowClick.current = true;
    setTimeout(() => {
      swallowClick.current = false;
    }, 0);
    const dx = e.clientX - d.x;
    const quick = e.timeStamp - d.t < FLICK_MS;
    if (cancelled || n < 2) {
      setDragX(0);
      setPos(rank);
      setInX(incoming ? -(width() + POP_STACK.backWait) : null);
      return;
    }
    if (dx < -POP_STACK.nextAt || (quick && dx < -POP_STACK.flyPast / 3)) {
      flyOut(dx);
      return;
    }
    if (incoming && (dx > POP_STACK.backAt || (quick && dx > POP_STACK.flyPast / 3))) {
      setBusy(true);
      setInX(0);
      setDragX(0);
      setPos(rank - 1);
      later(() => settle(-1), BACK_COMMIT_MS);
      return;
    }
    setDragX(0);
    setPos(rank);
    if (incoming) {
      setInX(-(width() + POP_STACK.backWait));
      later(() => {
        setIncoming(null);
        setInX(null);
      }, 220);
    }
  };

  /** The top card flies off to the left and the stack steps up behind it. */
  const flyOut = (from: number) => {
    setBusy(true);
    const card = topRef.current;
    const far = -(width() + POP_STACK.flyPast);
    const tilt = Math.max(-POP_STACK.tiltOut, Math.min(0, far / POP_STACK.tiltPer));
    // With no motion (reduced motion, or no Web Animations as in jsdom) the card takes its new place at once.
    const moves = !!card && typeof card.animate === 'function' && !prefersReducedMotion();
    if (card && moves) {
      card.animate(
        [
          { transform: `translateX(${from}px) rotate(${Math.max(-POP_STACK.tiltMax, from / POP_STACK.tiltPer)}deg)` },
          { transform: `translateX(${far}px) rotate(${tilt}deg)` },
        ],
        { duration: FLICK_COMMIT_MS, easing: FLY_EASE, fill: 'forwards' }
      );
    }
    setDragX(0);
    // The rank now, not the one this function was made with: a tap's steps call it from a callback made
    // on an earlier render, and the stack then stood still until the step was over (HOUP-932).
    setPos(now.current.rank + 1);
    if (moves) later(() => settle(1), FLICK_COMMIT_MS);
    else settle(1);
  };

  /** A tap on a chevron or a strip segment: one card at a time, the short way round (along the line for the today bar). */
  const queued = useRef(0);
  const stepOn = useCallback(() => {
    const todo = queued.current;
    const { n: count } = now.current;
    if (!todo || count < 2) {
      queued.current = 0;
      return;
    }
    if (todo > 0) {
      queued.current = todo - 1;
      flyOut(0);
    } else {
      queued.current = todo + 1;
      // With no motion the card before is simply on top.
      if (typeof Element.prototype.animate !== 'function' || prefersReducedMotion()) {
        settle(-1);
        return;
      }
      const { base: list, index: from } = now.current;
      setBusy(true);
      setIncoming(list[(((from - 1) % count) + count) % count]);
      setInX(-(width() + POP_STACK.backWait));
      later(() => {
        setInX(0);
        setPos(now.current.rank - 1);
        later(() => settle(-1), BACK_COMMIT_MS);
      }, 20);
    }
    // flyOut and the pull are stable for one step at a time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [later, settle]);
  // `line`: along Home's today bar, so the mark never runs back through the wrap (HOUP-913).
  // True when the stack takes the move (it refuses one while a card is in flight).
  const goTo = (to: number, way: 'round' | 'line' = 'round'): boolean => {
    if (!live || incoming || queued.current !== 0) return false;
    const steps = nowStackSteps(index, to, n, way);
    if (steps === 0) return false;
    queued.current = steps;
    setExpandedId(null);
    stepOn();
    return true;
  };
  useEffect(() => {
    if (live && !incoming && queued.current !== 0) stepOn();
  });
  // Home's today bar and the row under the card steer the stack (HOUP-884).
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  const place = useRef({ index, n, ids });
  place.current = { index, n, ids };
  useImperativeHandle(
    handle,
    () => ({
      goTo: (id: string) => {
        const to = place.current.ids.indexOf(id);
        return to >= 0 && goToRef.current(to, 'line') ? id : null;
      },
      next: () => {
        const { index: from, n: count, ids: list } = place.current;
        const to = (from + 1) % count;
        return count > 1 && goToRef.current(to) ? list[to] : null;
      },
      back: () => {
        const { index: from, n: count, ids: list } = place.current;
        const to = (from - 1 + count) % count;
        return count > 1 && goToRef.current(to) ? list[to] : null;
      },
    }),
    []
  );
  // Home's today bar reads where the stack is from here (HOUP-932): its mark goes where `pos` says, on the
  // cards' own transition, so it moves with them and never a step ahead or behind.
  const rankKey = nowStackRankIds(ids, index, leaving?.item.id ?? null).join('\n');
  useLayoutEffect(() => {
    link?.set({ pos: { at: pos, dragging }, rank0: rank - 1, ids: rankKey ? rankKey.split('\n').map((id) => id || null) : [] });
  }, [link, pos, dragging, rank, rankKey]);
  useEffect(() => (link ? () => link.set(null) : undefined), [link]);
  const topId = leaving ? null : n ? at(0).id : null;
  useEffect(() => {
    onTop?.(topId, index, n);
  }, [onTop, topId, index, n]);

  // ── Finishing ──────────────────────────────────────────────────────────
  const celebrate = (item: NowCardPagerItem) => {
    if (!live) return;
    run.current.owed = item;
    setBusy(true);
    setExpandedId(null);
    setLeaving({ item, at: index, count: total });
  };
  /** The stamp hits: the item is finished now, so Home's count rolls with it. */
  const stamped = () => {
    const owed = run.current.owed;
    run.current.owed = null;
    setHit((h) => h + 1);
    owed?.onComplete?.();
    later(peel, POP_CARD_STAMP.holdMs);
  };
  /** A corner lifts, the card flies off, and the next one pops up from under it. */
  const peel = () => {
    const { rank: was, n: left } = now.current;
    const { liftMs, flyMs, liftTiltDeg, liftScale, liftRise, flyPast, flyRise, flyTiltDeg, stepAfterMs, closeMs } = POP_CARD_STAMP;
    const card = outRef.current;
    if (card && typeof card.animate === 'function' && !prefersReducedMotion()) {
      const far = width() + flyPast;
      card.animate(
        [
          { transform: 'none', offset: 0 },
          { transform: `translateY(${-liftRise}px) rotate(${liftTiltDeg}deg) scale(${liftScale})`, offset: liftMs / (liftMs + flyMs), easing: FLY_EASE },
          { transform: `translate(${far}px, ${-liftRise - flyRise}px) rotate(${flyTiltDeg}deg) scale(${liftScale})`, offset: 1 },
        ],
        { duration: liftMs + flyMs, easing: LIFT_EASE, fill: 'forwards' }
      );
    }
    if (left > 0) later(() => setPos(was + 1), stepAfterMs);
    later(
      () => {
        const { n: count, leaving: gone, ids: list } = now.current;
        if (!gone) return;
        const to = count ? gone.at % count : 0;
        setLeaving(null);
        setBusy(false);
        if (count > 0) {
          setRank(was + 1);
          setPos(was + 1);
          setAnchor(anchorAt(to, list));
        }
      },
      liftMs + flyMs + (left > 0 ? 0 : closeMs)
    );
  };

  if (!topItem) return null;

  const stacked = total > 1;
  const openId = !leaving && expandedId !== null && expandedId === topItem.id ? expandedId : null;
  const slot = (cardRank: number) => Math.min(Math.max(cardRank - pos, 0), depth);
  const move: CSSProperties = dragging ? {} : { transition: 'transform var(--pop-spring-ms,330ms) var(--pop-spring,ease-out)' };
  // Edge pieces, the far one first so a nearer one paints over it.
  const edges: { rank: number; item: NowCardPagerItem }[] = [];
  if (stacked && n > 0) for (let k = depth + 1; k >= 1; k--) edges.push({ rank: rank + k, item: at(k - lead) });

  return (
    <div className={cn('flex flex-col gap-2', className)} data-stack="">
      <div
        ref={boxRef}
        className="relative"
        style={{
          height: height ?? undefined,
          marginBottom: depth * step.dy,
          transition: 'height var(--pop-spring-ms,330ms) var(--pop-spring,ease-out), margin-bottom var(--pop-spring-ms,330ms) var(--pop-spring,ease-out)',
        }}
      >
        {/* Each card is keyed by its item, so a card that leaves takes its
            fly-away transform with it and a card that comes to the top starts
            clean, at its place and with an untouched slide. (The phone does
            the opposite, because there a slot's view is driven by worklets
            that must not lose it.) */}
        {edges.map((edge) => (
          <div
            key={`edge:${edge.rank}`}
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-3xl border-[2.5px]"
            style={{
              borderColor: night ? VAPOR.ink : '#161616',
              background: cardFill ?? colours(edge.item.sectionId, night).fill,
              transform: `translate(${step.dx * slot(edge.rank)}px, ${step.dy * slot(edge.rank)}px)`,
              ...move,
            }}
          />
        ))}
        {nextItem && (
          <StackCard
            key={nextItem.id}
            ref={nextRef}
            item={nextItem}
            role="next"
            night={night}
            stacked={stacked}
            finishAs={finishAs}
            paint={cardFill ? { fill: cardFill, night } : undefined}
            style={{ transform: `translate(${step.dx * slot(rank + 1)}px, ${step.dy * slot(rank + 1)}px)`, ...move }}
            hideContent={dragX >= 0 && !leaving}
          />
        )}
        <StackCard
          key={topItem.id}
          ref={leaving ? outRef : topRef}
          item={topItem}
          role="top"
          night={night}
          stacked={stacked}
          finishAs={finishAs}
          paint={cardFill ? { fill: cardFill, night } : undefined}
          style={
            leaving
              ? {}
              : {
                  transform: `translate(${step.dx * slot(rank) + dragX}px, ${step.dy * slot(rank)}px) rotate(${n < 2 ? dragX / POP_STACK.loneTiltPer : Math.max(-POP_STACK.tiltMax, Math.min(0, dragX / POP_STACK.tiltPer))}deg)`,
                  ...move,
                }
          }
          expanded={openId === topItem.id}
          onToggleExpanded={live ? () => setExpandedId((open) => (open === topItem.id ? null : topItem.id)) : undefined}
          onOpen={live ? topItem.onOpen : undefined}
          onComplete={topItem.onComplete && live ? () => celebrate(topItem) : undefined}
          stamp={leaving ? stamped : undefined}
          hitKey={hit}
          headProps={{
            className: 'touch-pan-y',
            onPointerDown,
            onPointerMove,
            onPointerUp: (e) => endDrag(e, false),
            onPointerCancel: (e) => endDrag(e, true),
            onClickCapture: (e) => {
              if (!swallowClick.current) return;
              swallowClick.current = false;
              e.preventDefault();
              e.stopPropagation();
            },
          }}
        />
        {incoming && (
          <StackCard
            key="incoming"
            item={incoming}
            role="in"
            night={night}
            stacked={false}
            finishAs={finishAs}
            paint={cardFill ? { fill: cardFill, night } : undefined}
            style={{
              transform: `translateX(${inX ?? 0}px) rotate(${Math.max(-POP_STACK.backTiltMax, Math.min(0, (inX ?? 0) / POP_STACK.backTiltPer))}deg)`,
              ...(dragging ? {} : { transition: 'transform var(--pop-stack-land-ms,320ms) var(--pop-stack-land,ease-out)' }),
            }}
          />
        )}
      </div>
      {/* Where the card is in the queue, and the way through it with a mouse. */}
      {n > 1 && !cardFill && (
        <div className="flex items-center justify-center gap-2" aria-label="Up next" role="group">
          <PagerButton label="Previous item" disabled={!live || index === 0} onClick={() => void goTo(index - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </PagerButton>
          <div className="flex items-center gap-1.5 px-1" role="status" aria-label={`${index + 1} of ${n}`}>
            {base.map((item, k) => (
              <span key={item.id} className={cn('size-1.5 rounded-full', k === index ? 'bg-foreground/70' : 'bg-foreground/20')} />
            ))}
          </div>
          <PagerButton label="Next item" disabled={!live || index === n - 1} onClick={() => void goTo(index + 1)}>
            <ChevronRight className="h-4 w-4" />
          </PagerButton>
        </div>
      )}
    </div>
  );
}

/** One card of the stack. The top one is in flow and lays the stack out; the rest fill its box. */
function StackCard({
  ref,
  item,
  role,
  night,
  stacked,
  style,
  hideContent,
  stamp,
  hitKey,
  paint,
  ...rest
}: {
  ref?: React.Ref<HTMLDivElement>;
  item: NowCardPagerItem;
  role: 'top' | 'next' | 'in';
  night: boolean;
  stacked: boolean;
  style: CSSProperties;
  hideContent?: boolean;
  /** Done is stamped on the card: called at the hit. */
  stamp?: () => void;
  hitKey?: number;
  /** The card in this colour (Home's card under the today bar). */
  paint?: { fill: string; night: boolean };
  finishAs?: NowCardProps['finishAs'];
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onOpen?: () => void;
  onComplete?: () => void;
  headProps?: React.HTMLAttributes<HTMLDivElement>;
}) {
  const shade = paint ? (night ? VAPOR.ink : '#161616') : colours(item.sectionId, night).shade;
  return (
    <div
      ref={ref}
      data-card={role}
      className={cn('relative', role !== 'top' && 'pointer-events-none absolute inset-0')}
      style={style}
      inert={role === 'top' ? undefined : true}
    >
      <NowCardFrame key={item.id}
        sectionId={item.sectionId}
        Icon={item.Icon}
        eyebrow={item.eyebrow}
        eyebrowTone={item.eyebrowTone}
        title={item.title}
        meta={item.meta}
        progress={item.progress}
        body={item.body}
        footer={item.footer}
        {...rest}
        onComplete={rest.onComplete ?? (item.onComplete ? NOTHING : undefined)}
        deck={{ fill: role !== 'top', hideContent, paint, shadow: stacked && role === 'top' ? 'none' : `${night ? 6 : 5}px ${night ? 7 : 6}px 0 0 ${shade}` }}
        className="w-full"
      />
      {stamp && (
        <span className="pointer-events-none absolute right-5 top-9" aria-hidden>
          <DoneStamp key={hitKey} big onHit={stamp} />
        </span>
      )}
    </div>
  );
}

const NOTHING = () => {};
