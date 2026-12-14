"use client";

// HOUP-920: the send move, taps and reply arrival for the web EntityComments
// (pick page "Sending a comment": send=A, tap=A, arrive=A). The values live in
// core comment-send.ts, shared with the phone's EntityComments.
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  COMMENT_SEND,
  commentFlyAt,
  commentKey,
  playSound,
  springAt,
  springSettleSeconds,
  type EntityComment,
  type PopSpring,
  type SendRect,
} from "@homeup/core";
import { commit, tick } from "@/lib/haptics";

/** Keyframes that trace a spring from 0 to 1, each mapped by `at`, so web plays the phone's curve with its overshoot. */
function springFrames(spring: PopSpring, at: (v: number) => Keyframe): { frames: Keyframe[]; ms: number } {
  const seconds = springSettleSeconds(spring);
  const n = 32;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= n; i++) {
    const v = i === n ? 1 : springAt(spring, (seconds * i) / n);
    frames.push({ ...at(v), offset: i / n });
  }
  return { frames, ms: Math.round(seconds * 1000) };
}

function rectOf(el: Element): SendRect {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

const FADE: KeyframeAnimationOptions = { duration: 150, easing: "ease-out" };

/**
 * Plays each fresh comment's move once. Call `pressSend` from the submit
 * handler, before the comment is added, so the move starts at the box and the
 * comments already there can shuffle from where they were.
 */
export function useCommentSendMotion(comments: readonly EntityComment[]) {
  const listRef = useRef<HTMLDivElement>(null);
  const played = useRef(new Set<string>());
  const pending = useRef<{ box: SendRect; before: Map<string, number> } | null>(null);
  // Timers and flying copies still running, stopped if the list goes away mid-move.
  const live = useRef({ timers: new Set<ReturnType<typeof setTimeout>>(), copies: new Set<HTMLElement>() });
  useEffect(() => {
    const running = live.current;
    return () => {
      running.timers.forEach(clearTimeout);
      running.copies.forEach((c) => c.remove());
    };
  }, []);
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      live.current.timers.delete(t);
      fn();
    }, ms);
    live.current.timers.add(t);
  };

  const pressSend = (box: HTMLElement | null, button: HTMLElement | null) => {
    tick();
    playSound("comment.send");
    if (button && !reducedMotion()) {
      const s = COMMENT_SEND.pressScale;
      const { frames, ms } = springFrames(COMMENT_SEND.press, (v) => ({ transform: `scale(${s + (1 - s) * v})` }));
      button.animate(frames, { duration: ms });
    }
    const before = new Map<string, number>();
    listRef.current?.querySelectorAll<HTMLElement>("[data-comment-key]").forEach((el) => {
      before.set(el.dataset.commentKey!, el.getBoundingClientRect().top);
    });
    pending.current = box ? { box: rectOf(box), before } : null;
  };

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const reduce = reducedMotion();
    // Several replies at once (a reconnect) get one pop, not a loud stack.
    let arrived = false;
    for (const comment of comments) {
      const key = commentKey(comment);
      if (!comment.fresh || played.current.has(key)) continue;
      played.current.add(key);
      const el = list.querySelector<HTMLElement>(`[data-comment-key="${CSS.escape(key)}"]`);
      if (!el) continue;
      if (comment.fresh === "sent") {
        const start = pending.current;
        pending.current = null;
        el.scrollIntoView({ block: "nearest" });
        if (reduce || !start) {
          el.animate([{ opacity: 0 }, { opacity: 1 }], FADE);
          later(land, COMMENT_SEND.landHapticMs);
          continue;
        }
        shuffle(list, el, start.before);
        fly(el, start.box, live.current.copies);
        later(land, COMMENT_SEND.landHapticMs);
      } else {
        arrive(el, reduce, later);
        arrived = true;
      }
    }
    if (arrived) playSound("comment.arrive");
  }, [comments]);

  return { listRef, pressSend };
}

/** The comments already there move from where they were on the same spring. */
function shuffle(list: HTMLElement, added: HTMLElement, before: Map<string, number>) {
  list.querySelectorAll<HTMLElement>("[data-comment-key]").forEach((el) => {
    if (el === added) return;
    const was = before.get(el.dataset.commentKey!);
    if (was === undefined) return;
    const dy = was - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 0.5) return;
    const { frames, ms } = springFrames(COMMENT_SEND.fly, (v) => ({ transform: `translateY(${dy * (1 - v)}px)` }));
    el.animate(frames, { duration: ms });
  });
}

/** A copy of the new bubble flies from the box to it, then the bubble shows. */
function fly(el: HTMLElement, box: SendRect, copies: Set<HTMLElement>) {
  const to = rectOf(el);
  const copy = el.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-comment-key");
  copy.removeAttribute("data-comment-id");
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, {
    position: "fixed",
    left: "0",
    top: "0",
    margin: "0",
    zIndex: "80",
    pointerEvents: "none",
    boxSizing: "border-box",
  });
  document.body.appendChild(copy);
  copies.add(copy);
  el.style.opacity = "0";
  const { frames, ms } = springFrames(COMMENT_SEND.fly, (v) => {
    const p = commentFlyAt(box, to, v);
    return { transform: `translate(${p.x}px, ${p.y}px)`, width: `${p.width}px`, borderRadius: `${p.radius}px` };
  });
  copy.animate([{ opacity: COMMENT_SEND.flyOpacityFrom }, { opacity: 1 }], { duration: COMMENT_SEND.flyFadeMs, fill: "forwards" });
  const done = () => {
    copies.delete(copy);
    copy.remove();
    el.style.opacity = "";
  };
  const a = copy.animate(frames, { duration: ms, fill: "forwards" });
  a.onfinish = done;
  a.oncancel = done;
}

/** The pop as the copy lands: a firm tap and the land sound. */
function land() {
  commit();
  playSound("comment.land");
}

/** Someone else's reply slides in from the left, then wiggles, with a light tap. */
function arrive(el: HTMLElement, reduce: boolean, later: (fn: () => void, ms: number) => void) {
  if (reduce) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], FADE);
    return;
  }
  const from = COMMENT_SEND.arriveFromPx;
  const { frames, ms } = springFrames(COMMENT_SEND.fly, (v) => ({
    transform: `translateX(${from * (1 - v)}px)`,
    opacity: Math.min(1, v * COMMENT_SEND.arriveOpacityRate),
  }));
  el.animate(frames, { duration: ms });
  later(() => {
    el.animate(
      COMMENT_SEND.wiggleDeg.map((d) => ({ transform: `rotate(${d}deg)` })),
      { duration: COMMENT_SEND.wiggleMs }
    );
    tick();
  }, COMMENT_SEND.wiggleDelayMs);
}
