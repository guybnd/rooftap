"use client";

// A row's name changing under the eye (HOUP-1133, Guy's pick tidy B of Dec 23
// 2026): the old name goes up and fades, the new one springs up into its
// place, and the row's tile jumps. A row mounts these only while its name
// changes. Core NAME_SWAP has the numbers and use-tidy.ts the order. Phone
// twin: NameSwap in @homeup/ui.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { NAME_SWAP, springCss } from "@homeup/core";
import { prefersStillMotion } from "@/lib/still-motion";

const NAME_IN = springCss(NAME_SWAP.spring);
const TILE_IN = springCss(NAME_SWAP.tile.spring);

/** Mount it around the old name: that leaves at once. `name` changing brings the new one in. */
export function NameSwap({ name, children }: { name: string; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const old = useRef(name);
  const leaving = useRef<Animation | undefined>(undefined);
  useLayoutEffect(() => {
    if (prefersStillMotion()) return;
    if (old.current === name) {
      leaving.current = box.current?.animate?.([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: `0 ${-NAME_SWAP.by}px` }], {
        duration: NAME_SWAP.outMs,
        easing: "cubic-bezier(0.11, 0, 0.5, 0)",
        fill: "forwards",
      });
      return;
    }
    old.current = name;
    leaving.current?.cancel();
    box.current?.animate?.([{ translate: `0 ${NAME_SWAP.by}px` }, { translate: "0 0" }], { duration: NAME_IN.ms, easing: NAME_IN.easing });
  }, [name]);
  return (
    <span ref={box} className="block min-w-0">
      {children}
    </span>
  );
}

/** The tile next to it: one jump as the name changes. */
export function TileJump({ name, now = false, children }: { name: string; now?: boolean; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const old = useRef(now ? null : name);
  useLayoutEffect(() => {
    if (old.current === name) return;
    old.current = name;
    if (!prefersStillMotion()) box.current?.animate?.([{ scale: String(NAME_SWAP.tile.from) }, { scale: "1" }], { duration: TILE_IN.ms, easing: TILE_IN.easing });
  }, [name]);
  return (
    <span ref={box} className="inline-flex shrink-0">
      {children}
    </span>
  );
}
