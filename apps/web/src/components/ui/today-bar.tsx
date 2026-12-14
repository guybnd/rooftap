"use client";
// Pop Home's today bar (round 4 pick G, HOUP-884): one segment per item the
// count counts today, done / late / today in their own colours, and the Now
// card's item marked by an outlined box with a pointer down to the card, in the
// card's colour, that slides along the bar (picks B + M1, HOUP-916). Clicking a segment brings that item's
// card on top. There is no key on screen: a hold on the bar shows it for a
// moment. Numbers: core POP_TODAY_BAR. Phone twin: packages/ui today-bar.tsx.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { POP_INK, POP_TODAY_BAR, VAPOR, todayBarMarkBox, todayBarMarkPlace, todayBarPickHoldMs, todayBarRankSegs, todayBarScrubAt, todayBarSnap, todayBarNextLabel, todayBarPlace, todayBarWords, type NowCardLink, type TodayBarHeldSeg, type TodayBarSegment } from "@homeup/core";
import type { NowStackPos } from "./now-card";
import { stickerAttrs } from "./sticker";

const noSubscribe = () => () => {};
const noRanks = () => null;

export function TodayBar({
  segments,
  currentId,
  onPick,
  pickable,
  night,
  link,
}: {
  segments: readonly TodayBarSegment[];
  /** The Now card's item: the mark sits over its segment, in the card's colour. */
  currentId?: string | null;
  /** A click on a segment, or a drag along the bar let go there (HOUP-933). Null: the card cannot go there now. */
  onPick?: (id: string) => string | null | void;
  /** Ids the card can show (the Now queue); other segments take no click. */
  pickable?: readonly string[];
  night: boolean;
  /** The card stack's link (useNowCardLink): the mark then moves with the cards (HOUP-932). */
  link?: NowCardLink<NowStackPos> | null;
}) {
  const B = POP_TODAY_BAR;
  const fills = night ? B.fill.night : B.fill.day;
  const ink = night ? VAPOR.ink : POP_INK;
  const [keyOn, setKeyOn] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const empty = segments.length === 0;
  const [width, setWidth] = useState(0);
  // The mark is put down without a slide the first time it shows, then slides.
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.offsetWidth));
    ro.observe(el);
    setWidth(el.offsetWidth);
    return () => ro.disconnect();
    // The bar renders nothing with no segments, so the box is looked for again once it has some.
  }, [empty]);
  // A card being finished turns done while it still shows: the mark stays on it until the next card lands, then slides.
  const markAt = currentId ? segments.findIndex((s) => s.id === currentId) : -1;
  useEffect(() => {
    if (markAt >= 0 && width > 0 && !moving) {
      const t = setTimeout(() => setMoving(true), 50);
      return () => clearTimeout(t);
    }
  }, [markAt, width, moving]);
  useEffect(
    () => () => {
      if (hold.current) clearTimeout(hold.current);
      if (hide.current) clearTimeout(hide.current);
    },
    []
  );
  const ranks = useSyncExternalStore(link?.subscribe ?? noSubscribe, link?.get ?? noRanks, noRanks);
  // A leaving card keeps its segment until it is gone (core todayBarRankSegs).
  const heldSeg = useRef<TodayBarHeldSeg | null>(null);
  const segs = useMemo(() => {
    if (!ranks) return [];
    const r = todayBarRankSegs(ranks.ids, segments, heldSeg.current);
    heldSeg.current = r.held;
    return r.segs;
  }, [ranks, segments]);
  // ── A drag along the bar (HOUP-933): the mark follows the pointer; let go, it goes onto the nearest card
  // it can show and waits there until the stack has brought that card up. `scrubAt` is where the pointer
  // put it, `waiting` whether it waits for the stack.
  const [scrubAt, setScrubAt] = useState<number | null>(null);
  const [waiting, setWaiting] = useState(false);
  const drag = useRef<{ id: number; x: number; on: boolean; seg: number } | null>(null);
  const waitCap = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (waitCap.current) clearTimeout(waitCap.current);
  }, []);
  const ridingNow = ranks ? todayBarMarkPlace(ranks.pos.at, ranks.rank0, segs) : -1;
  // The stack got there: it has the mark again, in the same place.
  useEffect(() => {
    if (waiting && scrubAt !== null && Math.abs((ridingNow < 0 ? markAt : ridingNow) - scrubAt) < 0.01) {
      setWaiting(false);
      setScrubAt(null);
    }
  }, [waiting, scrubAt, ridingNow, markAt]);
  if (segments.length === 0) return null;
  const count = segments.length;
  const open = segments.map((s) => !!onPick && s.state !== "done" && (!pickable || pickable.includes(s.id)));
  const scrubs = width > 0 && count > 1 && markAt >= 0 && open.some(Boolean);
  const xIn = (e: ReactPointerEvent<HTMLDivElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left;
  const onDragDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    startHold();
    if (scrubs) drag.current = { id: e.pointerId, x: e.clientX, on: false, seg: -1 };
  };
  const onDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.on) {
      if (Math.abs(e.clientX - d.x) < 8) return;
      d.on = true;
      endHold();
      if (waitCap.current) clearTimeout(waitCap.current);
      setWaiting(false);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const p = todayBarScrubAt(xIn(e), width, count);
    d.seg = Math.round(p);
    setScrubAt(p);
  };
  const onDragUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    endHold();
    const d = drag.current;
    drag.current = null;
    if (!d || !d.on || d.id !== e.pointerId) return;
    // The click that ends a drag picks nothing.
    held.current = true;
    const to = todayBarSnap(todayBarScrubAt(xIn(e), width, count), open);
    const went = to >= 0 ? onPick?.(segments[to].id) : null;
    if (went === null || to < 0) {
      // Back to the card, on the transition, wherever the stack has it now.
      setWaiting(false);
      setScrubAt(null);
      return;
    }
    setWaiting(true);
    setScrubAt(to);
    // Should the stack never get there (the queue changed), the mark goes back to it.
    if (waitCap.current) clearTimeout(waitCap.current);
    waitCap.current = setTimeout(() => {
      setWaiting(false);
      setScrubAt(null);
    }, todayBarPickHoldMs(markAt, to) + 600);
  };
  const startHold = () => {
    held.current = false;
    if (hold.current) clearTimeout(hold.current);
    hold.current = setTimeout(() => {
      held.current = true;
      setKeyOn(true);
      if (hide.current) clearTimeout(hide.current);
      hide.current = setTimeout(() => setKeyOn(false), B.keyShowMs);
    }, B.keyHoldMs);
  };
  const endHold = () => {
    if (hold.current) clearTimeout(hold.current);
  };
  const done = segments.filter((s) => s.state === "done").length;
  const late = segments.filter((s) => s.state === "late").length;
  const last = segments.length - 1;
  const M = B.mark;
  const markLine = night ? M.nightLine : POP_INK;
  // With the stack's link the mark goes where the stack is, on the cards' own transition, so the two
  // move as one (HOUP-932, Guy: "staggered"). With no stack it slides on the step spring (pick M1).
  const riding = ridingNow;
  const place = scrubAt !== null ? scrubAt : riding >= 0 ? riding : markAt;
  const mark = markAt >= 0 && width > 0 ? todayBarMarkBox(width, segments.length, place) : null;
  const slide = !moving || (riding >= 0 && ranks?.pos.dragging) || (scrubAt !== null && !waiting)
    ? undefined
    : scrubAt !== null
      ? "transform var(--pop-stack-step-ms) var(--pop-stack-step)"
    : riding >= 0
      ? "transform var(--pop-spring-ms,330ms) var(--pop-spring,ease-out)"
      : "transform var(--pop-stack-step-ms) var(--pop-stack-step)";
  return (
    <div className="relative" ref={box}>
      <div
        role="progressbar"
        aria-label={todayBarWords(segments, done, late)}
        aria-valuemin={0}
        aria-valuemax={segments.length}
        aria-valuenow={done}
        className="flex overflow-hidden"
        style={{ height: B.height, border: `${B.line}px solid ${ink}`, borderRadius: 999, background: night ? VAPOR.panel : "#fff", touchAction: "pan-y" }}
        onPointerDown={onDragDown}
        onPointerMove={onDragMove}
        onPointerUp={onDragUp}
        onPointerLeave={endHold}
        onPointerCancel={(e) => {
          endHold();
          if (drag.current?.on) onDragUp(e);
          drag.current = null;
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {segments.map((s, i) => {
          // The mark carries the card's colour; the segment under it keeps its own (Guy, pick page).
          const fill = fills[s.state];
          const pick = !!onPick && s.state !== "done" && (!pickable || pickable.includes(s.id));
          const style = { flex: 1, background: fill, borderRight: i < last ? `${B.line}px solid ${ink}` : undefined };
          return pick ? (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              aria-hidden
              className="block h-full cursor-pointer"
              style={style}
              onClick={() => {
                if (held.current) return;
                // A click while the mark waits from a drag: the stack has it again.
                if (waitCap.current) clearTimeout(waitCap.current);
                setWaiting(false);
                setScrubAt(null);
                onPick?.(s.id);
              }}
            />
          ) : (
            <span key={s.id} aria-hidden className="block h-full" style={style} />
          );
        })}
      </div>
      {mark && (
        <div
          aria-hidden
          className="pointer-events-none absolute left-0 flex justify-center"
          style={{
            top: -M.rise,
            height: B.height + 2 * M.rise,
            width: mark.width,
            transform: `translateX(${mark.left}px)`,
            // Pick M1: it slides along the bar; with the stack linked, on the cards' own transition (none under reduced motion).
            transition: slide,
            border: `${M.line}px solid ${markLine}`,
            borderRadius: M.radius,
            background: fills.current,
          }}
        >
          <i
            className="absolute block"
            style={{
              top: B.height + 2 * M.rise - M.line - M.pointer.overlap,
              width: 0,
              height: 0,
              borderLeft: `${M.pointer.w / 2}px solid transparent`,
              borderRight: `${M.pointer.w / 2}px solid transparent`,
              borderTop: `${M.pointer.h}px solid ${markLine}`,
              // The pointer goes as the header folds: the card it points at scrolls away under the bar (HOUP-931).
              opacity: "var(--pop-fade-out, 1)",
            }}
          />
        </div>
      )}
      {keyOn && (
        <div
          aria-live="polite"
          {...stickerAttrs(
            { drop: B.key.drop },
            "absolute left-0 z-10 flex items-center font-semibold",
            {
              top: B.height + B.key.gap,
              gap: 12,
              padding: `${B.key.pad.y}px ${B.key.pad.x}px`,
              borderRadius: B.key.radius,
              border: `${B.key.line}px solid ${ink}`,
              background: night ? VAPOR.panel : "#fff",
              fontSize: B.key.px,
              color: night ? VAPOR.sub : "#555",
            }
          )}
        >
          {([
            [fills.done, "done"],
            [fills.late, "late"],
            [fills.today, "today"],
            ...(currentId ? [[fills.current, "this card"]] : []),
          ] as [string, string][]).map(([fill, label]) => (
            <span key={label} className="flex items-center" style={{ gap: 4 }}>
              <i
                className="inline-block"
                style={{ width: B.key.swatch.w, height: B.key.swatch.h, border: `${B.key.swatch.line}px solid ${ink}`, borderRadius: B.key.swatch.radius, background: fill }}
              />
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** The row under Home's card (round 4 G): Back, where the card is ("3 of 8 left"), Next card. Phone twin: packages/ui today-bar.tsx. */
export function NowCardNav({ index, count, doneToday, onBack, onNext, night }: { index: number; count: number; /** Finished today: with nothing left the row says "All done today". */ doneToday?: number; onBack: () => void; onNext: () => void; night: boolean }) {
  const N = POP_TODAY_BAR.nav;
  const many = count > 1;
  const ink = night ? VAPOR.text : POP_INK;
  const button = (label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      disabled={!many}
      className="cursor-pointer px-0.5 py-1 font-semibold underline disabled:invisible"
      style={{ fontSize: N.px, color: ink }}
    >
      {label}
    </button>
  );
  return (
    <div className="flex items-center justify-between" style={{ marginTop: N.gap }}>
      {button("Back", onBack)}
      <span className="font-semibold tabular-nums" aria-live="polite" style={{ fontSize: N.px, color: night ? VAPOR.sub : N.ink }}>
        {todayBarPlace(index, count, doneToday)}
      </span>
      {button(todayBarNextLabel(index, count), onNext)}
    </div>
  );
}
