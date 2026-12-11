"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  POP_GRAFFITI_BOX,
  popGraffitiColors,
  popGraffitiPlacements,
  popGraffitiShape,
  sectionHue,
  themeHasGraffiti,
  usePopGraffiti,
} from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { GraffitiParts } from "@/components/ui/graffiti-parts";

/*
 * Pop graffiti (pick page "Texture and graffiti", graffiti A, HOUP-886): the
 * website's margin doodles behind each app page, in the page's colours. The
 * shapes and spots are core data (pop-graffiti.ts); this file only draws them,
 * for the app (PageGraffiti); the site draws the same parts (graffiti-parts.tsx).
 */

/** Whether this device draws graffiti now: a graffiti theme and the Appearance switch on. */
export function useGraffitiOn(): boolean {
  const { theme } = useTheme();
  const on = usePopGraffiti();
  return on && themeHasGraffiti(theme);
}

/**
 * The page's doodles on the ground behind its content, like the section glow:
 * put it beside SectionGlow in the page's ground (position relative, its own
 * stacking layer). It fills that ground at z -1 and holds still while the page
 * scrolls over it, as on the phone (TabGround). Drawn once per page and size.
 */
export function PageGraffiti({ sectionId, seed = 0 }: { sectionId: string; seed?: number }) {
  const on = useGraffitiOn();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || typeof ResizeObserver === "undefined") return;
    const measure = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [on]);
  if (!on) return null;
  const colors = popGraffitiColors(sectionHue(sectionId));
  const spots = size.w ? popGraffitiPlacements(sectionId, size.w, size.h, seed) : [];
  return (
    <div ref={ref} aria-hidden data-slot="page-graffiti" className="pointer-events-none absolute inset-0 -z-[1] overflow-hidden">
      {spots.map((s, i) => (
        <svg
          key={i}
          viewBox={`0 0 ${POP_GRAFFITI_BOX.w} ${POP_GRAFFITI_BOX.h}`}
          className="absolute"
          style={{ left: s.x, top: s.y, width: s.size, height: (s.size * POP_GRAFFITI_BOX.h) / POP_GRAFFITI_BOX.w, transform: `rotate(${s.rot}deg)` } as CSSProperties}
        >
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <GraffitiParts parts={popGraffitiShape(s.side, s.shape)} colors={colors} />
          </g>
        </svg>
      ))}
    </div>
  );
}
