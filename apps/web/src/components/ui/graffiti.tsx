"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  POP_GRAFFITI_BOX,
  POP_GRAFFITI_IN,
  popGraffitiByTop,
  popGraffitiColors,
  popGraffitiPlacements,
  popGraffitiShape,
  sectionHue,
  themeHasGraffiti,
  useNavSpeed,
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

/** The swipe's curve and timings as CSS, from core POP_GRAFFITI_IN. */
const SWIPE_EASE = `cubic-bezier(${POP_GRAFFITI_IN.ease.join(", ")})`;

/** How a page's doodles came in: there at once, or swiped in from the left (`in-r`) or the right (`in-l`). */
type Arrive = "still" | "in-r" | "in-l";

function DoodleLayer({ sectionId, seed, size, arrive, fading = false, onGone }: { sectionId: string; seed: number; size: { w: number; h: number }; arrive: Arrive; fading?: boolean; onGone?: () => void }) {
  const colors = popGraffitiColors(sectionHue(sectionId));
  const spots = size.w ? popGraffitiByTop(popGraffitiPlacements(sectionId, size.w, size.h, seed)) : [];
  // A layer still swiping in keeps its swipes running while it fades, so nothing jumps.
  const fade: CSSProperties | undefined = fading ? { animation: `graffiti-out ${POP_GRAFFITI_IN.outMs}ms ease-in both` } : undefined;
  return (
    <div className="absolute inset-0" style={fade} onAnimationEnd={fading ? (e) => e.target === e.currentTarget && onGone?.() : undefined}>
      {spots.map((s, i) => (
        <svg
          key={i}
          viewBox={`0 0 ${POP_GRAFFITI_BOX.w} ${POP_GRAFFITI_BOX.h}`}
          className="absolute"
          data-slot="graffiti-doodle"
          style={
            {
              left: s.x,
              top: s.y,
              width: s.size,
              height: (s.size * POP_GRAFFITI_BOX.h) / POP_GRAFFITI_BOX.w,
              transform: `rotate(${s.rot}deg)`,
              animation:
                arrive !== "still"
                  ? `graffiti-swipe-${arrive === "in-r" ? "r" : "l"} ${POP_GRAFFITI_IN.wipeMs}ms ${SWIPE_EASE} ${POP_GRAFFITI_IN.startMs + i * POP_GRAFFITI_IN.stepMs}ms both`
                  : undefined,
            } as CSSProperties
          }
        >
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <GraffitiParts parts={popGraffitiShape(s.side, s.shape)} colors={colors} />
          </g>
        </svg>
      ))}
    </div>
  );
}

/** One page's doodles on screen; `n` counts switches, so each arrival keeps its own layer (React key) as it fades. */
interface Arrival {
  section: string;
  arrive: Arrive;
  n: number;
}

interface Shown {
  current: Arrival;
  leaving: Arrival | null;
  driftX: number;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The page's doodles on the ground behind its content, like the section glow:
 * put it beside SectionGlow in the page's ground (position relative, its own
 * stacking layer). It fills that ground at z -1 and holds still while the page
 * scrolls over it, as on the phone (TabGround). Drawn once per page and size.
 *
 * On a page switch the new page's doodles draw in (pick page "Graffiti draws
 * in", style C, 2026-12-20): a marker swipe uncovers each one the way the page
 * moved (`driftX`, its place in the nav order, core glowDriftX), top first,
 * starting at the switch, while the old page's doodles fade out. Timings are
 * core POP_GRAFFITI_IN, the phone's own; CSS animations, off under reduced
 * motion (globals.css) and the Plain animation setting.
 */
export function PageGraffiti({ sectionId, seed = 0, driftX = 0 }: { sectionId: string; seed?: number; driftX?: number }) {
  const on = useGraffitiOn();
  const plain = useNavSpeed() === "plain";
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [shown, setShown] = useState<Shown>({ current: { section: sectionId, arrive: "still", n: 0 }, leaving: null, driftX });
  const cur = shown.current;
  if (!on) {
    // Off (another theme, or the Graffiti switch): forget any fade or swipe, so turning it back on shows the page still.
    if (shown.leaving || cur.arrive !== "still" || cur.section !== sectionId) setShown({ current: { section: sectionId, arrive: "still", n: cur.n + 1 }, leaving: null, driftX });
  } else if (cur.section !== sectionId) {
    const moves = !plain && !reducedMotion();
    setShown({
      current: { section: sectionId, arrive: moves ? (driftX < shown.driftX ? "in-l" : "in-r") : "still", n: cur.n + 1 },
      leaving: moves ? cur : null,
      driftX,
    });
  } else if (shown.driftX !== driftX) {
    // The nav order changed under the same page (hidden sections load later): keep its place current for the next switch.
    setShown({ ...shown, driftX });
  }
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
  const { leaving } = shown;
  const gone = (n: number) => setShown((s) => (s.leaving?.n === n ? { ...s, leaving: null } : s));
  return (
    <div ref={ref} aria-hidden data-slot="page-graffiti" className="pointer-events-none absolute inset-0 -z-[1] overflow-hidden">
      {leaving && <DoodleLayer key={`layer-${leaving.n}`} sectionId={leaving.section} seed={seed} size={size} arrive={leaving.arrive} fading onGone={() => gone(leaving.n)} />}
      <DoodleLayer key={`layer-${cur.n}`} sectionId={cur.section} seed={seed} size={size} arrive={cur.arrive} />
    </div>
  );
}
