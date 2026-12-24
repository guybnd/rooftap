"use client";

// Hold a target to look inside (HOUP-1135, HOUP-1196, Guy's pick x3 of Dec 23
// 2026): the page dims, the target opens and what is in it fans out while the
// mouse or the finger is down. CarryArea (carry.tsx) starts the hold and draws
// this over the page, and nothing at rest. The numbers and sums are core's
// look-inside.ts; the browser plays each move as one animation. Phone twin:
// look-inside.tsx in @homeup/ui.
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CARRY_HAND, CARRY_FLIGHT, CARRY_HOLD, LOOK_INSIDE, CARRY_PIVOT, gulpAt, lookInside, holdTremble, peekFan, peekPose, springAt, springCss, themeHueScheme, type LookInsideSession, type PeekFan, type PopSpring } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { CarryCardFace, FLOATING_CARD } from "@/components/ui/carry-card-face";
import { stickerAttrs } from "@/components/ui/sticker";
import { commit } from "@/lib/haptics";
import { prefersStillMotion } from "@/lib/still-motion";

const EASE_OUT = "cubic-bezier(0.25, 0.46, 0.45, 0.94)";
const FRAMES = 30;
const IN_MS = springCss(LOOK_INSIDE.in).ms;
const OUT_MS = springCss(LOOK_INSIDE.out).ms;
const steps = Array.from({ length: FRAMES + 1 }, (_, i) => i / FRAMES);
const TREMBLE = steps.map((a) => ({ translate: `${holdTremble(a)}px` }));
const GULP = steps.map((p) => ({ scale: `${gulpAt(p).x} ${gulpAt(p).y}` }));

interface HoldAnswers {
  /** What to show, asked once the press has lasted. */
  open: () => (Pick<LookInsideSession, "target" | "picture" | "items" | "line"> & { top: number }) | null;
  /** The look inside was let go in place, so the click that follows is not meant. */
  released: () => void;
}

/** A press on a target. It trembles, then opens; it folds back when the press ends. A mouse that moves on drags the target instead (carry.tsx). */
export function startHold(card: HTMLElement, e: React.PointerEvent, { open, released }: HoldAnswers): void {
  if (e.button !== 0) return;
  const { clientX, clientY, pointerId, pointerType } = e;
  let on = false;
  const tremble = prefersStillMotion() ? undefined : card.animate?.(TREMBLE, { duration: CARRY_HOLD.ms - CARRY_HOLD.trembleAtMs, delay: CARRY_HOLD.trembleAtMs });
  const timer = setTimeout(() => {
    const inside = open();
    if (!inside) return;
    on = true;
    commit();
    const { target, picture, items, line, top } = inside;
    lookInside.open({ target, picture, items, line, fan: peekFan(picture, Math.max(1, items.length), { width: window.innerWidth, top }) });
  }, CARRY_HOLD.ms);
  const stop = () => {
    clearTimeout(timer);
    tremble?.cancel();
    for (const [type, listener] of Object.entries(listeners)) window.removeEventListener(type, listener as EventListener, true);
    if (!on) return;
    fold();
    released();
  };
  const fold = () => void lookInside.close(prefersStillMotion() ? "now" : "back");
  const listeners = {
    pointermove: (ev: PointerEvent) => {
      if (!on && Math.hypot(ev.clientX - clientX, ev.clientY - clientY) > CARRY_HAND.slopPx) stop();
    },
    pointerup: (ev: PointerEvent) => ev.pointerId === pointerId && stop(),
    pointercancel: stop,
    blur: stop,
    // A finger's long press asks for the browser's own menu, and a finger that slides asks to scroll.
    contextmenu: (ev: Event) => {
      if (pointerType === "mouse") return;
      ev.preventDefault();
      ev.stopPropagation();
    },
    touchmove: (ev: TouchEvent) => on && ev.cancelable && ev.preventDefault(),
    keydown: (ev: KeyboardEvent) => ev.key === "Escape" && (on ? fold() : stop()),
  };
  for (const [type, listener] of Object.entries(listeners)) window.addEventListener(type, listener as EventListener, { capture: true, passive: false });
}

export function LookInside() {
  const session = lookInside.useSession();
  return session && createPortal(<PeekLayer key={session.id} session={session} />, document.body);
}

function PeekLayer({ session }: { session: LookInsideSession }) {
  const { target, picture, items, line, fan, away } = session;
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
  return (
    <div aria-hidden data-look-inside className="pointer-events-none fixed inset-0 z-[70] overflow-hidden [contain:strict]">
      <div ref={shade} className="absolute inset-0" style={{ backgroundColor: dark ? scrim.dark : scrim.light, opacity: away ? 0 : scrim.opacity }} />
      {/* A target that was picked up is in the hand now. */}
      {away !== "taken" && (
        <div ref={whole} className="absolute" style={{ left: picture.x, top: picture.y, width: picture.w, height: picture.h, transformOrigin: `50% ${CARRY_PIVOT.picture * 100}%` }}>
          {target.picture({ place: `k:${target.id}`, size: picture.w, open: !away })}
        </div>
      )}
      {/* The first card is drawn last, on top. */}
      {fan.to.map((_, i) => fan.to.length - 1 - i).map((i) => <PeekCard key={i} index={i} fan={fan} item={items[i]} line={line} away={!!away} />)}
    </div>
  );
}

const styleAt = (fan: PeekFan, index: number, v: number) => {
  const { x, y, lean, scale, opacity } = peekPose(fan.from, fan.to[index], v);
  return { transform: `translate(${x}px,${y}px) rotate(${lean}deg) scale(${scale})`, opacity };
};

function PeekCard({ index, fan, item, line, away }: { index: number; fan: PeekFan; item: LookInsideSession["items"][number] | undefined; line: string; away: boolean }) {
  const { card, staggerMs } = LOOK_INSIDE;
  const ref = useRef<HTMLDivElement>(null);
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
  return (
    <div
      ref={ref}
      {...stickerAttrs({ drop: "xl", dropColor: "var(--pop-tone-glow)" }, FLOATING_CARD, { left: -card.width / 2, top: -card.height / 2, width: card.width, height: card.height, ...styleAt(fan, index, away ? 0 : 1) })}
    >
      {item ? <CarryCardFace item={item} /> : <span className="flex-1 text-center text-sm text-muted-foreground">{line}</span>}
    </div>
  );
}
