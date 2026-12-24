"use client";

// Hold a target to look inside (HOUP-1135, HOUP-1196, Guy's pick x3 of Dec 23
// 2026): the page dims, the target opens and what is in it fans out. Slide onto a
// card and let go to open it. Let go beside them and they stay (HOUP-1199): click
// one to open it, drag it out, or drag the target itself. CarryArea (carry.tsx)
// starts the hold and draws this over the page, and nothing at rest. The numbers and sums are core's
// look-inside.ts; the browser plays each move as one animation. Phone twin:
// look-inside.tsx in @homeup/ui.
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { CARRY_HAND, CARRY_FLIGHT, CARRY_HOLD, LOOK_INSIDE, CARRY_PIVOT, gulpAt, lookInside, holdTremble, peekFan, peekPartAt, peekPose, springAt, springCss, themeHueScheme, type LookInsideSession, type PeekFan, type PopSpring } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { CarryCardFace, FLOATING_CARD } from "@/components/ui/carry-card-face";
import { stickerAttrs } from "@/components/ui/sticker";
import { commit } from "@/lib/haptics";
import { prefersStillMotion } from "@/lib/still-motion";
import { cn } from "@/lib/utils";

const EASE_OUT = "cubic-bezier(0.25, 0.46, 0.45, 0.94)";
const FRAMES = 30;
const IN_MS = springCss(LOOK_INSIDE.in).ms;
const OUT_MS = springCss(LOOK_INSIDE.out).ms;
const steps = Array.from({ length: FRAMES + 1 }, (_, i) => i / FRAMES);
const TREMBLE = steps.map((a) => ({ translate: `${holdTremble(a)}px` }));
const GULP = steps.map((p) => ({ scale: `${gulpAt(p).x} ${gulpAt(p).y}` }));

interface HoldAnswers {
  /** What to show, asked once the press has lasted. */
  open: () => (Pick<LookInsideSession, "target" | "key" | "picture" | "card" | "items" | "line"> & { top: number }) | null;
  /** The press on an open target ended, so the click that follows is not meant. */
  released: () => void;
  /** It ended on this card of the fan. */
  pick: (key: string) => void;
}

/** Folds the open target back in. `out` was taken out of it. */
export const foldInside = (how: "back" | "taken" = "back", out?: string): boolean => lookInside.close(prefersStillMotion() ? "now" : how, out);

/** The card of the fan under the pressed mouse or finger stands out. */
function markUnder(card: number | null): void {
  for (const el of document.querySelectorAll<HTMLElement>("[data-peek-card]")) el.toggleAttribute("data-under", el.dataset.peekCard === String(card));
}

/** A press on a target. It trembles, then opens, and the press can end on one of its cards. A mouse that moves on before that drags the target instead (carry.tsx). */
export function startHold(card: HTMLElement, e: React.PointerEvent, { open, released, pick }: HoldAnswers): void {
  if (e.button !== 0) return;
  const { clientX, clientY, pointerId, pointerType } = e;
  let on = false;
  const tremble = prefersStillMotion() ? undefined : card.animate?.(TREMBLE, { duration: CARRY_HOLD.ms - CARRY_HOLD.trembleAtMs, delay: CARRY_HOLD.trembleAtMs });
  const timer = setTimeout(() => {
    const inside = open();
    if (!inside) return;
    on = true;
    commit();
    const { top, ...shown } = inside;
    lookInside.open({ ...shown, fan: peekFan(shown.picture, Math.max(1, shown.items.length), { width: window.innerWidth, top }) });
  }, CARRY_HOLD.ms);
  const stop = () => {
    clearTimeout(timer);
    tremble?.cancel();
    for (const [type, listener] of Object.entries(listeners)) window.removeEventListener(type, listener as EventListener, true);
    if (on) released();
  };
  const giveUp = () => {
    stop();
    if (on) foldInside();
  };
  let slid = false;
  /** The card under the point, once the press has moved: at rest it is on the target's own card, also where the fan lies over it. */
  const cardAt = ({ clientX: x, clientY: y }: PointerEvent): number | null => {
    const session = lookInside.session();
    slid ||= Math.hypot(x - clientX, y - clientY) > LOOK_INSIDE.slidePx;
    const part = slid && session && !session.away ? peekPartAt(session.fan.to, session.card, x, y) : null;
    return typeof part === "number" && session?.items[part] ? part : null;
  };
  const listeners = {
    pointermove: (ev: PointerEvent) => {
      // The button came up outside the window.
      if (on && ev.pointerType === "mouse" && ev.buttons === 0) {
        markUnder(null);
        stop();
        lookInside.wait();
      } else if (on) markUnder(cardAt(ev));
      else if (Math.hypot(ev.clientX - clientX, ev.clientY - clientY) > CARRY_HAND.slopPx) stop();
    },
    pointerup: (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const at = on ? cardAt(ev) : null;
      const picked = at === null ? undefined : lookInside.session()?.items[at];
      markUnder(null);
      stop();
      if (picked) pick(picked.key);
      else if (on) lookInside.wait();
    },
    pointercancel: giveUp,
    blur: giveUp,
    // The browser's own drag of a picture, and of selected words.
    dragstart: (ev: Event) => ev.preventDefault(),
    selectstart: (ev: Event) => ev.preventDefault(),
    // A finger's long press asks for the browser's own menu, and a finger that slides asks to scroll.
    contextmenu: (ev: Event) => {
      if (pointerType === "mouse") return;
      ev.preventDefault();
      ev.stopPropagation();
    },
    touchmove: (ev: TouchEvent) => on && ev.cancelable && ev.preventDefault(),
    keydown: (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      if (!on) return stop();
      ev.preventDefault();
      ev.stopPropagation();
      foldInside();
    },
  };
  for (const [type, listener] of Object.entries(listeners)) window.addEventListener(type, listener as EventListener, { capture: true, passive: false });
}

/** `onOpen`: a click on a card of the fan or on the open target. A press on one of them goes to the CarryArea around this, which may drag it. */
export function LookInside({ onOpen }: { onOpen: (key: string) => void }) {
  const session = lookInside.useSession();
  return session && createPortal(<PeekLayer key={session.id} session={session} onOpen={onOpen} />, document.body);
}

function PeekLayer({ session, onOpen }: { session: LookInsideSession; onOpen: (key: string) => void }) {
  const { target, key, picture, card, items, line, fan, waits, away, out } = session;
  const { theme } = useTheme();
  const { scrim } = LOOK_INSIDE;
  const shade = useRef<HTMLDivElement>(null);
  const whole = useRef<HTMLDivElement>(null);
  const dark = themeHueScheme(theme) === "dark";
  useLayoutEffect(() => {
    if (prefersStillMotion()) return;
    shade.current?.animate?.({ opacity: away ? [scrim.opacity, 0] : [0, scrim.opacity] }, { duration: away ? scrim.outMs : scrim.inMs, easing: EASE_OUT });
    if (away) whole.current?.animate?.(GULP, { duration: CARRY_FLIGHT.squashMs, delay: scrim.outMs });
  }, [away, scrim]);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!waits) return;
    // The keys are this layer's now, not the page's under it.
    const before = document.activeElement;
    const mine = layer.current;
    mine?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      foldInside();
    };
    // The page under it moved.
    const onSize = () => void lookInside.close("now");
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onSize);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onSize);
      const at = document.activeElement;
      if (before instanceof HTMLElement && (at === document.body || mine?.contains(at))) before.focus({ preventScroll: true });
    };
  }, [waits]);
  return (
    <div
      ref={layer}
      tabIndex={-1}
      aria-hidden={!waits}
      data-look-inside
      onClick={() => foldInside()}
      // A finger that rests before it drags.
      onContextMenu={(e) => e.preventDefault()}
      className={cn("fixed inset-0 z-[70] touch-none overflow-hidden outline-none [contain:strict]", !waits && "pointer-events-none")}
    >
      <div ref={shade} className="absolute inset-0" style={{ backgroundColor: dark ? scrim.dark : scrim.light, opacity: away ? 0 : scrim.opacity }} />
      {/* A target that was picked up is in the hand now. */}
      {away !== "taken" && (
        <div ref={whole} className="absolute" style={{ left: picture.x, top: picture.y, width: picture.w, height: picture.h, transformOrigin: `50% ${CARRY_PIVOT.picture * 100}%` }}>
          {target.picture({ place: `k:${target.id}`, size: picture.w, open: !away })}
        </div>
      )}
      {/* All of the target, to drag it or open it. */}
      {waits && (
        <div
          data-drag-item={key}
          className="absolute"
          style={{ left: card.x, top: card.y, width: card.w, height: card.h }}
          onClick={(e) => {
            e.stopPropagation();
            foldInside("taken");
            onOpen(key);
          }}
        />
      )}
      {/* The first card is drawn last, on top. One that was taken out is in the hand. */}
      {fan.to.map((_, i) => fan.to.length - 1 - i).map((i) =>
        out && items[i]?.key === out ? null : (
          <PeekCard
            key={i}
            index={i}
            fan={fan}
            item={items[i]}
            line={line}
            away={!!away}
            from={target.id}
            onOpen={() => {
              foldInside();
              onOpen(items[i].key);
            }}
          />
        )
      )}
    </div>
  );
}

const styleAt = (fan: PeekFan, index: number, v: number) => {
  const { x, y, lean, scale, opacity } = peekPose(fan.from, fan.to[index], v);
  return { transform: `translate(${x}px,${y}px) rotate(${lean}deg) scale(${scale})`, opacity };
};

function PeekCard({ index, fan, item, line, away, from: targetId, onOpen }: { index: number; fan: PeekFan; item: LookInsideSession["items"][number] | undefined; line: string; away: boolean; from: string; onOpen: () => void }) {
  const { card, staggerMs, under } = LOOK_INSIDE;
  const ref = useRef<HTMLButtonElement & HTMLDivElement>(null);
  const since = useRef(0);
  useLayoutEffect(() => {
    if (prefersStillMotion()) return;
    const now = performance.now();
    // Let go while it is still on its way out: it turns back from where it is.
    const from = away ? springAt(LOOK_INSIDE.in, (now - since.current) / 1000) : 0;
    const play = (spring: PopSpring, ms: number, delay: number) =>
      ref.current?.animate?.(steps.map((p) => styleAt(fan, index, from + ((away ? 0 : 1) - from) * springAt(spring, (p * ms) / 1000))), { duration: ms, delay, fill: "backwards" });
    if (away) play(LOOK_INSIDE.out, OUT_MS, 0);
    else {
      since.current = now + index * staggerMs;
      play(LOOK_INSIDE.in, IN_MS, index * staggerMs);
    }
  }, [away, fan, index, staggerMs]);
  const style = { left: -card.width / 2, top: -card.height / 2, width: card.width, height: card.height, ...styleAt(fan, index, away ? 0 : 1) };
  const sticker = { drop: "xl", dropColor: "var(--pop-tone-glow)" } as const;
  if (!item) {
    return (
      <div ref={ref} {...stickerAttrs(sticker, FLOATING_CARD, style)}>
        <span className="flex-1 text-center text-sm text-muted-foreground">{line}</span>
      </div>
    );
  }
  const mark = { "--under-grow": 1 + under.grow, "--under-tint": under.tint, "--under-ms": `${under.ms}ms` } as CSSProperties;
  return (
    <button
      ref={ref}
      type="button"
      data-peek-card={index}
      data-drag-item={item.key}
      data-from-target={targetId}
      {...stickerAttrs(sticker, cn(FLOATING_CARD, "peek-card select-none text-left"), { ...style, ...mark })}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      <CarryCardFace item={item} />
    </button>
  );
}
