"use client";

// The loading shape on web (HOUP-719, Guy's picks "skel" A and "swap" A,
// Dec 8 2026), the twin of packages/ui skeleton.tsx. A page with nothing saved
// yet draws a ghost Hero card and a ghost list card in the theme's own card
// look, with soft ink bars where the words go, and the bars breathe
// (globals.css .skeleton-breath). Nothing shows for the first
// SKELETON.showAfterMs. When the content replaces it, the content lands the
// way a page arrives (view-transitions.ts arriveContent). Values: core
// skeleton.ts, from the pick page's mock.

import * as React from "react";
import { SKELETON, skeletonRowWidths, useNothingSaved } from "@homeup/core";
import { cn } from "@/lib/utils";
import { arriveContent } from "@/lib/view-transitions";
import { ListGroup } from "./list-item";
import { NotSavedPage } from "./page-loading";

const breath = { animationDuration: `${SKELETON.breathMs}ms` } as React.CSSProperties;
const bar = (width: number | string, height: number, radius: number | string = 999): React.CSSProperties => ({
  width,
  height,
  borderRadius: radius,
  backgroundColor: `color-mix(in srgb, var(--foreground) ${SKELETON.barAlpha * 100}%, transparent)`,
});
const outline = `color-mix(in srgb, var(--foreground) ${SKELETON.outlineAlpha * 100}%, transparent)`;

export function SkeletonRow({ index = 0 }: { index?: number }) {
  const w = skeletonRowWidths(index);
  return (
    <div className="skeleton-breath flex min-h-[55px] items-center gap-3 p-3" style={breath}>
      <span
        className="shrink-0 rounded-full"
        style={{ width: 36, height: 36, border: `2.5px solid ${outline}`, backgroundColor: `color-mix(in srgb, var(--foreground) ${SKELETON.tileAlpha * 100}%, transparent)` }}
      />
      <span className="flex min-w-0 flex-1 flex-col" style={{ gap: SKELETON.barGapPx }}>
        <span style={bar(`${w.title}%`, SKELETON.titleBarPx)} />
        <span style={bar(`${w.sub}%`, SKELETON.subBarPx)} />
      </span>
      <span className="shrink-0" style={{ width: 24, height: 24, borderRadius: 7, border: `2.5px solid ${outline}` }} />
    </div>
  );
}

export function SkeletonList({ rows = SKELETON.rows, className }: { rows?: number; className?: string }) {
  return (
    <ListGroup className={className}>
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonRow key={i} index={i} />
      ))}
    </ListGroup>
  );
}

export function SkeletonHero({ className }: { className?: string }) {
  return (
    <ListGroup className={cn("px-4 py-3.5", className)}>
      <div className="skeleton-breath flex flex-col" style={{ ...breath, gap: SKELETON.heroLabel.gapPx }}>
        <span style={bar(SKELETON.heroNumber.width, SKELETON.heroNumber.height, SKELETON.heroNumber.radius)} />
        <span style={bar(SKELETON.heroLabel.width, SKELETON.heroLabel.height)} />
      </div>
    </ListGroup>
  );
}

/**
 * A whole page still loading with nothing saved. Return it where a page
 * showed "Loading…". When it goes, the content that replaced it lands.
 */
export function SkeletonPage({ hero = true, rows, className }: { hero?: boolean; rows?: number; className?: string }) {
  const [show, setShow] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setShow(true), SKELETON.showAfterMs);
    return () => clearTimeout(timer);
  }, []);
  // Shown, then replaced: the content lands, in the same task as its commit so nothing paints first.
  const shown = React.useRef(false);
  React.useEffect(() => {
    shown.current = show;
  }, [show]);
  // Only when the content replaced it on the same page: leaving the page while it shows is the route's own move.
  React.useLayoutEffect(() => {
    const path = window.location.pathname;
    return () => {
      if (!shown.current || window.location.pathname !== path) return;
      const root = document.documentElement.dataset;
      if (root.navHold !== undefined || root.navTransition !== undefined) return;
      queueMicrotask(arriveContent);
    };
  }, []);
  const nothingSaved = useNothingSaved();
  if (nothingSaved) return <NotSavedPage />;
  if (!show) return <div className={cn("p-4", className)} aria-busy="true" />;
  return (
    <div className={cn("mx-auto flex w-full max-w-3xl flex-col gap-4 p-4", className)} role="progressbar" aria-label="Loading" aria-busy="true">
      {hero ? <SkeletonHero /> : null}
      <SkeletonList rows={rows} />
    </div>
  );
}
