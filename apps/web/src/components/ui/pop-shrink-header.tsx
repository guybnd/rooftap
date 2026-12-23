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

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import {
  GRAPHITE_HEADER,
  GRAPHITE_SKY_CHART,
  graphiteHeaderBarBottom,
  graphiteHeaderLabelMute,
  graphiteHeaderLabelWiden,
  graphiteHeaderMove,
  POP_HEADER,
  POP_HEADER_BAND,
  popBandChrome,
  popHeaderBarBottom,
  popHeaderCorrection,
  popHeaderLabelBeside,
  popBandLabelWiden,
  popHeaderLabelWiden,
  popSkyChartWidth,
  POP_SKY_CHART,
  popHeaderLineOpacity,
  popHeaderGroundFill,
  popHeaderBandMove,
  popHeaderMove,
  popHeaderProgress,
  popHeaderFadeOut,
  popSkyBare,
  popSkyGrow,
  popBandSkySwap,
  popSkyStickerOut,
  type PopHeaderPart,
  type PopSkyChartLook,
} from "@homeup/core";
import { cn } from "@/lib/utils";
import { useGraffitiOn } from "@/components/ui/graffiti";

interface PartEntry {
  /** `bandChrome`: the sky band's own box (PopShrinkBandChrome), drawn from the band's weather (part bandSky). */
  part: PopHeaderPart | "bandChrome";
  el: HTMLElement;
  fix: { x: number; y: number };
  /** Graphite: the part's place at rest and the font size it is drawn at (count and label). */
  place: { x: number; y: number; width: number; height: number };
  fontPx?: number;
}

interface ShrinkValue {
  on: boolean;
  /** The folded bar's weather chart width (core popSkyChartWidth). */
  skyChartWidth: number;
  /** Graphite's head (HOUP-760): parts go in a straight line to the Graphite bar, and the sky part keeps its size. */
  graphite: boolean;
  skyLook: PopSkyChartLook;
  register: (entry: PartEntry) => () => void;
}

const ShrinkContext = createContext<ShrinkValue | null>(null);

/** The box an element scrolls in. */
export function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

function clearPart(e: PartEntry) {
  if (e.part === "bandChrome") {
    for (const k of ["left", "top", "width", "height", "right", "bottom"] as const) e.el.style[k] = "";
  }
  // (opacity, pointer and visibility are cleared below for every part)
  e.el.style.transform = "";
  e.el.style.opacity = "";
  e.el.style.pointerEvents = "";
  e.el.style.visibility = "";
}

export function PopShrinkHeader({
  enabled = true,
  graphite = false,
  band = false,
  className,
  children,
}: {
  enabled?: boolean;
  /** Graphite's number head (theme kit head "number"): folds onto the Graphite mock's bar (HOUP-760). */
  graphite?: boolean;
  /** The Pop sky band header (Guy's pick B, fold F1, HOUP-842): its parts fold in straight lines. */
  band?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const graffiti = useGraffitiOn();
  const graffitiOn = useRef(graffiti);
  graffitiOn.current = graffiti;
  const line = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLButtonElement>(null);
  const parts = useRef(new Set<PartEntry>());
  const scroller = useRef<HTMLElement | null>(null);
  const geo = useRef({ height: 0, statusBottom: 0, measured: false, numWidth: 0, hostWidth: 0 });
  const skyLook = graphite ? GRAPHITE_SKY_CHART : POP_SKY_CHART;
  const [skyChartWidth, setSkyChartWidth] = useState<number>(skyLook.width);
  const barBottomOf = useCallback((statusBottom: number) => (graphite ? graphiteHeaderBarBottom(statusBottom) : popHeaderBarBottom(statusBottom)), [graphite]);

  const apply = useCallback(() => {
    const sc = scroller.current;
    if (!sc) return;
    const { height, statusBottom, numWidth, hostWidth } = geo.current;
    const range = height - barBottomOf(statusBottom);
    const p = popHeaderProgress(sc.scrollTop, range);
    let num: PartEntry | undefined;
    let label: PartEntry | undefined;
    for (const e of parts.current) {
      if (e.part === "num") num = e;
      if (e.part === "label") label = e;
    }
    const widen = popHeaderLabelWiden(numWidth, num?.fontPx);
    // A label beside the count at rest (HOUP-824) ends where one under it would.
    const beside = num?.place && label?.place ? popHeaderLabelBeside(num.place.x, label.place.x) : 0;
    const ctx = {
      statusBottom,
      hostWidth,
      num: num?.place ?? { x: 0, y: 0, width: 0, height: 0 },
      numPx: num?.fontPx ?? 0,
      labelPx: label?.fontPx ?? 0,
    };
    let bandSky: PartEntry | undefined;
    for (const e of parts.current) if (e.part === "bandSky") bandSky = e;
    for (const e of parts.current) {
      if (e.part === "bandChrome") {
        // The band's box is drawn, not scaled, so its ink outline keeps its width (HOUP-842).
        if (!bandSky || graphite) continue;
        const r = popBandChrome(p, e.place, bandSky.place, bandSky.fix);
        Object.assign(e.el.style, { left: `${r.x - e.place.x}px`, top: `${r.y - e.place.y}px`, width: `${r.width}px`, height: `${r.height}px`, right: "auto", bottom: "auto", opacity: String(r.opacity) });
        // Faded out, its button leaves the tab order and takes no clicks (the folded bar never opens the weather).
        e.el.style.visibility = r.opacity <= 0 ? "hidden" : "";
        e.el.style.pointerEvents = r.opacity <= 0 ? "none" : "";
        continue;
      }
      const m = graphite
        ? graphiteHeaderMove(e.part, p, e.place, ctx)
        : band
          ? popHeaderBandMove(e.part, p, e.part === "label" ? { x: e.fix.x + widen + beside, y: e.fix.y } : e.fix, num?.fontPx, bandSky?.fix)
          : popHeaderMove(e.part, p, e.part === "label" ? { x: e.fix.x + widen + beside, y: e.fix.y } : e.fix, num?.fontPx);
      e.el.style.transform = `translate(${m.x}px, ${m.y}px) scale(${m.scale})${m.scaleY !== undefined ? ` scaleY(${m.scaleY})` : ""}`;
      e.el.style.opacity = String(m.opacity);
      if (e.part === "fade" || e.part === "chips" || e.part === "bandText") {
        // Gone: no pointer, and out of the tab order and the screen reader too.
        const gone = p >= (graphite ? GRAPHITE_HEADER.fade.to : e.part === "bandText" ? POP_HEADER_BAND.textOut.to : POP_HEADER.fade.to);
        e.el.style.pointerEvents = gone ? "none" : "";
        e.el.style.visibility = gone ? "hidden" : "";
      }
    }
    if (ground.current) {
      ground.current.style.height = `${-statusBottom + height - range * p}px`;
      // Pop graffiti (HOUP-888): at rest the ground lets the page's doodles show; it fills in as the header folds.
      ground.current.style.backgroundColor = graffitiOn.current ? `color-mix(in srgb, var(--background) ${Math.round(popHeaderGroundFill(p) * 100)}%, transparent)` : "";
    }
    if (line.current) line.current.style.opacity = String(popHeaderLineOpacity(p));
    // The weather fades to its bare temperature and its chart grows out (HOUP-750, pop-sky-fold.tsx).
    const h = host.current;
    if (h) {
      // Graphite: the folded label turns to the muted ink (HOUP-760).
      h.style.setProperty("--pop-label-mute", String(graphite ? graphiteHeaderLabelMute(p) : 0));
      const out = popSkyStickerOut(p);
      h.style.setProperty("--pop-sky-out", String(out));
      // Once it has faded out the sticker leaves the tab order too: the folded bar never opens the weather.
      h.style.setProperty("--pop-sky-sticker", out >= 1 ? "hidden" : "visible");
      h.style.setProperty("--pop-sky-bare", String(popSkyBare(p)));
      h.style.setProperty("--pop-sky-grow", String(popSkyGrow(p)));
      h.style.setProperty("--pop-band-swap", String(popBandSkySwap(p)));
      // What a part that leaves as the header folds still shows: the today bar's pointer reads it (HOUP-931).
      h.style.setProperty("--pop-fade-out", String(popHeaderFadeOut(p)));
    }
    // Past half folded, a press anywhere on the bar takes the page back to its top.
    if (top.current) top.current.style.display = p > POP_HEADER_BAR_PRESS_AT ? "" : "none";
  }, [graphite, barBottomOf, band]);

  // Where everything sits at rest: transforms off, read, back on.
  const measure = useCallback(() => {
    const h = host.current;
    const sc = scroller.current;
    if (!h || !sc) return;
    for (const e of parts.current) {
      e.el.style.transform = "none";
      if (e.part === "bandChrome") clearPart(e);
    }
    const hr = h.getBoundingClientRect();
    const cr = sc.getBoundingClientRect();
    // On web the "status bar" is the scroll container's top. The header's distance below it is read at the
    // top of the page, where the header is not pinned yet; later reads keep it.
    const statusBottom = sc.scrollTop === 0 || !geo.current.measured ? -(hr.top - cr.top + sc.scrollTop) : geo.current.statusBottom;
    let numWidth = 0;
    let numPx = 0;
    let labelWidth = 0;
    for (const e of parts.current) {
      const r = e.el.getBoundingClientRect();
      e.place = { x: r.left - hr.left, y: r.top - hr.top, width: r.width, height: r.height };
      e.fix = e.part === "bandChrome" ? { x: 0, y: 0 } : popHeaderCorrection(e.part, { x: r.left - hr.left, y: r.top - hr.top, width: r.width, height: r.height }, statusBottom, hr.width);
      if (e.part === "num") {
        numWidth = r.width;
        numPx = e.fontPx ?? 0;
      }
      if (e.part === "label") labelWidth = r.width;
    }
    geo.current = { height: h.offsetHeight, statusBottom, measured: true, numWidth, hostWidth: hr.width };
    setSkyChartWidth(
      graphite
        ? popSkyChartWidth(hr.width, graphiteHeaderLabelWiden(numWidth, numPx), GRAPHITE_SKY_CHART)
        : popSkyChartWidth(hr.width, popHeaderLabelWiden(numWidth, numPx) + (band ? popBandLabelWiden(labelWidth) : 0)),
    );
    h.style.top = `${-statusBottom}px`;
    if (ground.current) ground.current.style.top = `${statusBottom}px`;
    if (top.current) {
      top.current.style.top = `${statusBottom}px`;
      top.current.style.height = `${barBottomOf(statusBottom) - statusBottom}px`;
    }
    apply();
  }, [apply, graphite, barBottomOf, band]);

  const register = useCallback(
    (entry: PartEntry) => {
      parts.current.add(entry);
      requestAnimationFrame(measure);
      // A part that changes size (the count going from 9 to 10) moves the ones beside it without
      // resizing the header, so its own size change measures again (HOUP-824).
      // Not the band's own box: the fold itself resizes it every frame (the band around it is measured as its parts).
      const ro = typeof ResizeObserver === "undefined" || entry.part === "bandChrome" ? null : new ResizeObserver(() => requestAnimationFrame(measure));
      ro?.observe(entry.el);
      return () => {
        ro?.disconnect();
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
      h.style.removeProperty("--pop-label-mute");
      h.style.removeProperty("--pop-sky-out");
      h.style.removeProperty("--pop-sky-sticker");
      h.style.removeProperty("--pop-sky-bare");
      h.style.removeProperty("--pop-sky-grow");
      if (top.current) top.current.style.display = "none";
      geo.current.measured = false;
    };
  }, [enabled, apply, measure]);

  // The Graffiti switch or the theme changed: redraw the ground's fill now.
  useEffect(() => {
    apply();
  }, [graffiti, apply]);

  const value = useMemo<ShrinkValue>(() => ({ on: enabled, register, skyChartWidth, graphite, skyLook }), [enabled, register, skyChartWidth, graphite, skyLook]);

  return (
    <ShrinkContext.Provider value={value}>
      {/* z-[15]: over the rows (their swipe layer is z-10), under the offline and syncing pills (sticky z-20 at the scroller's top). */}
      <div ref={host} className={cn(enabled && "pointer-events-none sticky z-[15]")}>
        {/* The ground from the top of the page: it hides the page that scrolls under the bar. */}
        <div ref={ground} aria-hidden data-slot="head-ground" className={cn("absolute -left-4 -right-4", enabled ? "pointer-events-auto bg-background" : "hidden")}>
          <div
            ref={line}
            className="absolute inset-x-0 bottom-0 opacity-0"
            // Graphite: a 1 px line in the border colour (the Graphite mock's bar).
            style={graphite ? { height: GRAPHITE_HEADER.line.px, background: "var(--border)" } : { height: POP_HEADER.line.px, background: "var(--pop-ink, var(--foreground))" }}
          />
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
  fontPx,
  as: Tag = "div",
  className,
  style,
  children,
  ...aria
}: {
  part: PopHeaderPart;
  /** Graphite: the font size the count or label is drawn at, so it ends at the mock's size. */
  fontPx?: number;
  /** A span inside a heading (phrasing content only); drawn as a block either way. */
  as?: "div" | "span";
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
    return register({ part, el: ref.current, fix: { x: 0, y: 0 }, place: { x: 0, y: 0, width: 0, height: 0 }, fontPx });
  }, [on, register, part, fontPx]);
  return (
    <Tag
      ref={ref as RefObject<HTMLDivElement & HTMLSpanElement>}
      className={cn(Tag === "span" && "block", on && "pointer-events-auto origin-top-left will-change-transform", className)}
      style={style}
      {...aria}
    >
      {children}
    </Tag>
  );
}

/** The folded bar's weather chart width for this header (the mock's 180 pt, less on a narrow screen). */
export function usePopSkyChartWidth(): number {
  return useContext(ShrinkContext)?.skyChartWidth ?? POP_SKY_CHART.width;
}

/** The folded chart's look for this header's theme, and whether its sky part keeps its size (Graphite). */
export function usePopSkyFoldLook(): { look: PopSkyChartLook; graphite: boolean } {
  const shrink = useContext(ShrinkContext);
  return { look: shrink?.skyLook ?? POP_SKY_CHART, graphite: !!shrink?.on && !!shrink.graphite };
}

/**
 * The sky band's own box (Guy's pick B, fold F1, HOUP-842): it fills the band at rest and, as the header folds,
 * closes to a pill around the weather at the bar's right end and fades (core popBandChrome). Put it first in the
 * band (position: relative), with the band's look on it. Outside a folding header it just fills the band.
 */
export function PopShrinkBandChrome({ className, style, children }: { className?: string; style?: CSSProperties; children?: ReactNode }) {
  const shrink = useContext(ShrinkContext);
  const ref = useRef<HTMLDivElement>(null);
  const on = !!shrink?.on;
  const register = shrink?.register;
  useEffect(() => {
    if (!on || !register || !ref.current) return;
    return register({ part: "bandChrome", el: ref.current, fix: { x: 0, y: 0 }, place: { x: 0, y: 0, width: 0, height: 0 } });
  }, [on, register]);
  return (
    <div ref={ref} className={cn("absolute inset-0", on && "pointer-events-auto", className)} style={style}>
      {children}
    </div>
  );
}
