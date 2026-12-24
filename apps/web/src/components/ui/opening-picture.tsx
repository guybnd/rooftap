"use client";

// A picture that opens under a carried thing and swallows it (HOUP-1131,
// HOUP-1196, Guy's picks web A and fly A of Dec 23 2026). A target is drawn as
// two halves, so its front can tip open and a sheet of paper can drop in
// between. The page passes the halves in (Documents: a folder's back and front).
// It is mounted only once something is over a target. Opening is a CSS
// transition, so it costs the page nothing; the paper and the gulp are drawn by
// the frame loop in carry.tsx. `SheetOfPaper` is what a thing turns into on its
// way in, and `TargetLine` is what a target says it holds. Phone twin, with the
// same numbers: opening-picture.tsx in @homeup/ui.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CARRY_HAND, CARRY_OPEN, CARRY_PIVOT, SHEET_PAPER, popSpring, springCss } from "@homeup/core";
import { drawn, carryStore } from "@/lib/carry-stage";
import { cn } from "@/lib/utils";

const OPEN = springCss(CARRY_OPEN.open);
const SHUT = springCss(CARRY_OPEN.shut);

/** A thing as a sheet of paper: its colour across the top, its picture under it. */
export function SheetOfPaper({ width, height, fill, line, children }: { width: number; height: number; fill: string; line: string; /** The picture, core `sheetIcon(width)` wide. */ children: ReactNode }) {
  return (
    <span className="relative flex items-center justify-center overflow-hidden rounded-[6px_7px_5px_6px] border-2" style={{ width, height, backgroundColor: SHEET_PAPER, borderColor: line, color: line }}>
      <span className="absolute inset-x-0 top-0 h-[22%] border-b-2" style={{ backgroundColor: fill, borderColor: line }} />
      <span className="mt-[18%]">{children}</span>
    </span>
  );
}

export interface OpeningPictureProps {
  /** This target's place: `p:` on the page, `t:` in a side list, `k:` in a look inside. It opens less in a side list. */
  place: string;
  /** The picture's width and height. */
  size: number;
  height: number;
  /** What stays, and what tips open in front of the paper. */
  behind: ReactNode;
  front: ReactNode;
  open: boolean;
}

/** A target in two halves. It opens while `open`. */
export function OpeningPicture({ place, size, height, behind, front, open }: OpeningPictureProps) {
  const items = carryStore.useSession()?.items;
  const whole = useRef<HTMLSpanElement>(null);
  // It is drawn shut first, so that opening is a move and not where it starts.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    void whole.current?.offsetWidth;
    setOpened(open);
  }, [open]);
  useLayoutEffect(() => {
    const node = whole.current;
    if (!node) return;
    drawn.pictures.set(place, node);
    return () => void drawn.pictures.delete(place);
  }, [place]);
  const spring = opened ? OPEN : SHUT;
  const o = opened ? 1 : 0;
  const move = (property: string): CSSProperties => ({ transitionProperty: property, transitionDuration: `${spring.ms}ms`, transitionTimingFunction: spring.easing });
  const grow = /^[pk]:/.test(place) ? CARRY_OPEN.growCard : CARRY_OPEN.grow;
  return (
    <span ref={whole} data-open={opened || undefined} className="absolute inset-0 block" style={{ transformOrigin: `50% ${CARRY_PIVOT.picture * 100}%`, scale: String(1 + grow * o), ...move("scale") }}>
      {behind}
      {items?.slice(0, CARRY_HAND.shown).map((item, i) => (
        <span key={item.key} data-slot-paper={i} className="absolute opacity-0" style={{ left: size * 0.21, top: height * 0.08 }}>
          {item.sheet({ width: size * 0.58, height: height * 0.84 })}
        </span>
      ))}
      <span
        className="absolute inset-0 block"
        style={{ transformOrigin: `50% ${CARRY_PIVOT.front * 100}%`, transform: `perspective(${size * 3}px) rotateX(${o * CARRY_OPEN.tiltDeg}deg) scaleY(${1 - o * CARRY_OPEN.squash})`, ...move("transform") }}
      >
        {front}
      </span>
    </span>
  );
}

/** Something is near a place, or on its way in: how its picture is drawn. */
export interface PlaceShows<T> {
  /** The moving picture is there: something is over it or was a moment ago. */
  moving: boolean;
  open: boolean;
  /** What it says it holds. It waits while things are on their way in. */
  shows: T;
}

/** Goes on the box around a target's picture, which the flight aims for. The box keeps its size as the picture in it moves. */
export const PICTURE_BOX = { "data-target-picture": "" };

/** A target's picture where things can be dropped, inside its `PICTURE_BOX`. */
export function TargetPicture<T>({ place, shows, children }: { place: string; shows: T; children: (at: PlaceShows<T>) => ReactNode }) {
  const state = carryStore.useTargetState(place);
  const holds = state === "taking" || state === "waits";
  const [was, setWas] = useState(shows);
  if (!holds && was !== shows) setWas(shows);
  return children({ moving: !!state && state !== "waits", open: state !== "near", shows: was });
}

const LINE_OUT_MS = 90;
const LINE_IN = springCss(popSpring(0.75, 0.55));

/** What a target holds. It waits while things fly in, then the new count rolls up. */
export function TargetLine({ place, line, className, children }: { place: string; line: string; className?: string; children?: (line: string) => ReactNode }) {
  const state = carryStore.useTargetState(place);
  const holds = state === "taking" || state === "waits";
  const [shown, setShown] = useState(line);
  // Things flew in, so the new count rolls instead of just showing.
  const [rolls, setRolls] = useState(false);
  if (holds && !rolls) setRolls(true);
  if (!holds && !rolls && shown !== line) setShown(line);
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = text.current;
    if (!rolls || holds || !node) return;
    const settle = () => {
      setShown(line);
      setRolls(false);
    };
    if (shown === line || !node.animate) return settle();
    const out = node.animate({ opacity: [1, 0], transform: ["none", "translateY(-9px)"] }, { duration: LINE_OUT_MS, easing: "ease-in", fill: "forwards" });
    out.onfinish = () => {
      settle();
      node.animate({ transform: ["translateY(10px)", "none"] }, { duration: LINE_IN.ms, easing: LINE_IN.easing });
    };
    return () => {
      out.onfinish = null;
      out.cancel();
    };
  }, [rolls, holds, shown, line]);
  return (
    <span ref={text} className={cn("flex", className)}>
      {children ? children(shown) : <span className="truncate">{shown}</span>}
    </span>
  );
}
