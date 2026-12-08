"use client";

// Pop motion, round 2 "header" (Guy picked A, 2026-12-07): a page's big
// header shrinks into a slim bar as the page scrolls, and the bar stays at
// the top. The numbers and paths are core pop-header.ts (a port of the picked
// mock); this is the web's view of them. Native twin:
// packages/ui/src/components/pop-shrink-header.tsx.
//
// The header is sticky (the browser pins it, so it never lags the scroll);
// its parts are moved from the scroll container's scroll event, straight on
// their style, with no React render. Wrap each part that moves in
// <PopShrinkPart part="num" | "label" | "sky" | "meter" | "chips" | "fade">.
// The same elements render whether it folds or not, so turning it on (the
// weather loads after the first paint) remounts nothing.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  POP_HEADER,
  popHeaderBarBottom,
  popHeaderCorrection,
  popHeaderLabelWiden,
  popSkyChartWidth,
  POP_SKY_CHART,
  popHeaderLineOpacity,
  popHeaderMove,
  popHeaderProgress,
  popSkyBare,
  popSkyGrow,
  popSkyStickerOut,
  type PopHeaderPart,
} from "@homeup/core";
import { cn } from "@/lib/utils";

interface PartEntry {
  part: PopHeaderPart;
  el: HTMLElement;
  fix: { x: number; y: number };
}

interface ShrinkValue {
  on: boolean;
  /** The folded bar's weather chart width (core popSkyChartWidth). */
  skyChartWidth: number;
  register: (entry: PartEntry) => () => void;
}

const ShrinkContext = createContext<ShrinkValue | null>(null);

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

function clearPart(e: PartEntry) {
  e.el.style.transform = "";
  e.el.style.opacity = "";
  e.el.style.pointerEvents = "";
  e.el.style.visibility = "";
}

export function PopShrinkHeader({ enabled = true, className, children }: { enabled?: boolean; className?: string; children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLButtonElement>(null);
  const parts = useRef(new Set<PartEntry>());
  const scroller = useRef<HTMLElement | null>(null);
  const geo = useRef({ height: 0, statusBottom: 0, measured: false, numWidth: 0 });
  const [skyChartWidth, setSkyChartWidth] = useState<number>(POP_SKY_CHART.width);

  const apply = useCallback(() => {
    const sc = scroller.current;
    if (!sc) return;
    const { height, statusBottom, numWidth } = geo.current;
    const range = height - popHeaderBarBottom(statusBottom);
    const p = popHeaderProgress(sc.scrollTop, range);
    const widen = popHeaderLabelWiden(numWidth);
    for (const e of parts.current) {
      const m = popHeaderMove(e.part, p, e.part === "label" ? { x: e.fix.x + widen, y: e.fix.y } : e.fix);
      e.el.style.transform = `translate(${m.x}px, ${m.y}px) scale(${m.scale})`;
      e.el.style.opacity = String(m.opacity);
      if (e.part === "fade" || e.part === "chips") {
        // Gone: no pointer, and out of the tab order and the screen reader too.
        const gone = p >= POP_HEADER.fade.to;
        e.el.style.pointerEvents = gone ? "none" : "";
        e.el.style.visibility = gone ? "hidden" : "";
      }
    }
    if (ground.current) ground.current.style.height = `${-statusBottom + height - range * p}px`;
    if (line.current) line.current.style.opacity = String(popHeaderLineOpacity(p));
    // The weather fades to its bare temperature and its chart grows out (HOUP-750, pop-sky-fold.tsx).
    const h = host.current;
    if (h) {
      const out = popSkyStickerOut(p);
      h.style.setProperty("--pop-sky-out", String(out));
      // Once it has faded out the sticker leaves the tab order too: the folded bar never opens the weather.
      h.style.setProperty("--pop-sky-sticker", out >= 1 ? "hidden" : "visible");
      h.style.setProperty("--pop-sky-bare", String(popSkyBare(p)));
      h.style.setProperty("--pop-sky-grow", String(popSkyGrow(p)));
    }
    // Past half folded, a press anywhere on the bar takes the page back to its top.
    if (top.current) top.current.style.display = p > POP_HEADER_BAR_PRESS_AT ? "" : "none";
  }, []);

  // Where everything sits at rest: transforms off, read, back on.
  const measure = useCallback(() => {
    const h = host.current;
    const sc = scroller.current;
    if (!h || !sc) return;
    for (const e of parts.current) e.el.style.transform = "none";
    const hr = h.getBoundingClientRect();
    const cr = sc.getBoundingClientRect();
    // On web the "status bar" is the scroll container's top. The header's distance below it is read at the
    // top of the page, where the header is not pinned yet; later reads keep it.
    const statusBottom = sc.scrollTop === 0 || !geo.current.measured ? -(hr.top - cr.top + sc.scrollTop) : geo.current.statusBottom;
    let numWidth = 0;
    for (const e of parts.current) {
      const r = e.el.getBoundingClientRect();
      e.fix = popHeaderCorrection(e.part, { x: r.left - hr.left, y: r.top - hr.top, width: r.width }, statusBottom);
      if (e.part === "num") numWidth = r.width;
    }
    geo.current = { height: h.offsetHeight, statusBottom, measured: true, numWidth };
    setSkyChartWidth(popSkyChartWidth(hr.width, popHeaderLabelWiden(numWidth)));
    h.style.top = `${-statusBottom}px`;
    if (ground.current) ground.current.style.top = `${statusBottom}px`;
    if (top.current) {
      top.current.style.top = `${statusBottom}px`;
      top.current.style.height = `${popHeaderBarBottom(statusBottom) - statusBottom}px`;
    }
    apply();
  }, [apply]);

  const register = useCallback(
    (entry: PartEntry) => {
      parts.current.add(entry);
      requestAnimationFrame(measure);
      return () => {
        parts.current.delete(entry);
        clearPart(entry);
      };
    },
    [measure],
  );

  useLayoutEffect(() => {
    const h = host.current;
    if (!enabled || !h) return;
    const sc = scrollParent(h);
    if (!sc) return;
    scroller.current = sc;
    measure();
    sc.addEventListener("scroll", apply, { passive: true });
    const ro = new ResizeObserver(() => measure());
    ro.observe(h);
    return () => {
      sc.removeEventListener("scroll", apply);
      ro.disconnect();
      scroller.current = null;
      for (const e of parts.current) clearPart(e);
      h.style.top = "";
      h.style.removeProperty("--pop-sky-out");
      h.style.removeProperty("--pop-sky-sticker");
      h.style.removeProperty("--pop-sky-bare");
      h.style.removeProperty("--pop-sky-grow");
      if (top.current) top.current.style.display = "none";
      geo.current.measured = false;
    };
  }, [enabled, apply, measure]);

  const value = useMemo<ShrinkValue>(() => ({ on: enabled, register, skyChartWidth }), [enabled, register, skyChartWidth]);

  return (
    <ShrinkContext.Provider value={value}>
      {/* z-[15]: over the rows (their swipe layer is z-10), under the offline and syncing pills (sticky z-20 at the scroller's top). */}
      <div ref={host} className={cn(enabled && "pointer-events-none sticky z-[15]")}>
        {/* The ground from the top of the page: it hides the page that scrolls under the bar. */}
        <div ref={ground} aria-hidden className={cn("absolute -left-4 -right-4", enabled ? "pointer-events-auto bg-background" : "hidden")}>
          <div ref={line} className="absolute inset-x-0 bottom-0 opacity-0" style={{ height: POP_HEADER.line.px, background: "var(--pop-ink, var(--foreground))" }} />
        </div>
        {/* The page's own layout (a grid on a wide screen) is on this box, so the children stay its items. */}
        <div className={cn("relative", className)}>{children}</div>
        {/* Guy (HOUP-750): "Pressing on the top bar should just bring us up to the top no matter where i press". */}
        <button
          ref={top}
          type="button"
          aria-label="Back to the top"
          className="pointer-events-auto absolute -left-4 -right-4 z-10 cursor-pointer"
          style={{ display: "none" }}
          onClick={() =>
            scroller.current?.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
          }
        />
      </div>
    </ShrinkContext.Provider>
  );
}

/** Past this much of the fold, a press on the bar takes the page back to its top (as on the phone). */
const POP_HEADER_BAR_PRESS_AT = 0.5;

/** One part of a PopShrinkHeader. Outside one, or with it off, it holds still. */
export function PopShrinkPart({
  part,
  className,
  style,
  children,
  ...aria
}: {
  part: PopHeaderPart;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const shrink = useContext(ShrinkContext);
  const ref = useRef<HTMLDivElement>(null);
  const on = !!shrink?.on;
  const register = shrink?.register;
  useEffect(() => {
    if (!on || !register || !ref.current) return;
    return register({ part, el: ref.current, fix: { x: 0, y: 0 } });
  }, [on, register, part]);
  return (
    <div ref={ref} className={cn(on && "pointer-events-auto origin-top-left will-change-transform", className)} style={style} {...aria}>
      {children}
    </div>
  );
}

/** The folded bar's weather chart width for this header (the mock's 180 pt, less on a narrow screen). */
export function usePopSkyChartWidth(): number {
  return useContext(ShrinkContext)?.skyChartWidth ?? POP_SKY_CHART.width;
}
