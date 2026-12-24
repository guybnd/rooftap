"use client";

// The places that come down at the top while something is carried (HOUP-1136,
// HOUP-1196, Guy's pick x4 of Dec 23 2026). CarryArea (carry.tsx) draws it over
// the page, only while something is in hand. The page's source says which tiles
// there are (Documents: Share, Remind me, Just me and Bin), and core's
// drop-strip.ts where they go. Phone twin: DropStrip in @homeup/ui.
import { useLayoutEffect, useRef } from "react";
import { DROP_STRIP, isPopTheme, springCss, type DropPlace, type DropStripSpot } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { useTilePaint } from "@/hooks/use-tile-paint";
import { stickerAttrs } from "@/components/ui/sticker";
import { carryStore, type CarryTile } from "@/lib/carry-stage";
import { prefersStillMotion } from "@/lib/still-motion";
import { cn } from "@/lib/utils";

const IN = springCss(DROP_STRIP.in);
const OUT = springCss(DROP_STRIP.out);
const OPEN = springCss(DROP_STRIP.open);
const SHUT = springCss(DROP_STRIP.shut);
const CORNERS = DROP_STRIP.corners.map((c) => `${c}px`).join(" ");

export function DropStrip({ spot }: { spot: DropStripSpot<CarryTile> }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (prefersStillMotion()) return;
    const [from, to, spring] = spot.away ? [0, DROP_STRIP.outBy - spot.top, OUT] : [DROP_STRIP.from - spot.top, 0, IN];
    box.current?.animate?.({ transform: [`translateY(${from}px)`, `translateY(${to}px)`] }, { duration: spring.ms, easing: spring.easing, fill: "forwards" });
  }, [spot.away, spot.top]);
  return (
    <div ref={box} className="absolute inset-0">
      {spot.places.map((place, i) => (
        <Tile key={place.id} place={place} tile={spot.tiles[i]} />
      ))}
    </div>
  );
}

function Tile({ place, tile }: { place: DropPlace; tile: CarryTile }) {
  const { id, x, y, w, h } = place;
  const { label, colour, Icon } = tile;
  const { theme } = useTheme();
  const pop = isPopTheme(theme);
  const paint = useTilePaint(colour);
  const open = carryStore.useTargetState(id) === "open";
  const spring = open ? OPEN : SHUT;
  return (
    <div
      {...stickerAttrs({ drop: "m", dropColor: paint.drop }, cn("absolute flex flex-col items-center justify-center font-semibold", !paint.text && "text-foreground"), {
        left: x,
        top: y,
        width: w,
        height: h,
        gap: DROP_STRIP.inner,
        borderRadius: CORNERS,
        fontSize: DROP_STRIP.text,
        lineHeight: "15px",
        backgroundColor: paint.fill,
        ...(pop ? { border: `2.5px solid ${paint.ink}` } : null),
        ...(paint.text ? { color: paint.text } : null),
        scale: open ? String(1 + DROP_STRIP.grow) : "1",
        transition: `scale ${spring.ms}ms ${spring.easing}`,
      })}
    >
      <Icon size={DROP_STRIP.icon} strokeWidth={2.1} color={paint.ink} />
      {label}
    </div>
  );
}
