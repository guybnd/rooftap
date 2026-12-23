"use client";

// The page head (Guy picked A, 2026-12-23, HOUP-808): a page's lede and its
// buttons, which shrink into a slim bar as the page scrolls. One part for
// every page; the numbers and paths are core page-head.ts (the picked mock's
// own). Native twin: packages/ui/src/components/page-head.tsx.
//
// It folds at phone width only, as Home's header does; on a wide screen it is
// the page's lede and nothing more. The head is sticky (the browser pins it,
// so it never lags the scroll), and its parts are moved from the scroller's
// scroll event, straight on their style, with no React render.
//
// A part is any element that carries `data-head-part` (core PageHeadPart).
// HeroLede marks its own; a page with a lede of its own (Costs) marks them by
// hand. The head must be a direct child of the page's own column, or it would
// scroll away with the box around it.
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  NO_HEAD_PLACE,
  PAGE_HEAD,
  isPopTheme,
  pageHeadFoot,
  pageHeadGone,
  pageHeadLine,
  pageHeadMove,
  pageHeadProgress,
  pageHeadRange,
  popHeaderGroundFill,
  type PageHeadContext,
  type PageHeadPart,
  type PageHeadPlace,
} from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { useGraffitiOn } from "@/components/ui/graffiti";
import { scrollParent } from "@/components/ui/pop-shrink-header";
import { HeroLede, type HeroLedeProps } from "@/components/ui/hero-lede";
import { DESKTOP_MIN_WIDTH, useMediaQuery } from "@/lib/desktop-layout";
import { cn } from "@/lib/utils";

/** What the page scrolls to lands this far under the folded bar. */
const LAND_GAP = 8;

/**
 * The bar's own buttons stand in that room. Without this the browser takes them for hidden when the keyboard moves to
 * one, and scrolls the page up to show it. -64 px is the room: barPx and LAND_GAP (page-head.test.tsx).
 */
const IN_REACH = "[&_:is(a,button,input,select,[tabindex])]:scroll-mt-[-64px]";

interface Part {
  el: HTMLElement;
  part: PageHeadPart;
  place: PageHeadPlace;
}

export interface PageHeadProps extends Omit<HeroLedeProps, "value" | "size" | "trailing"> {
  /** The head's opacity while the page shows something over it (Groceries' search card). The folded bar's ground stays solid. */
  dim?: number;
  /** The page's buttons. They stay on the folded bar. */
  actions?: ReactNode;
  /** The lede's number. Without one the head is a plain block of the page. */
  value?: ReactNode;
  /** Beside a stacked lede: the buttons stand on its foot and wrap under it, or at its top. */
  actionsAt?: "end" | "start";
  /** What stands close over the lede: Documents' folder path. */
  title?: ReactNode;
  /** A switch above the lede. */
  above?: ReactNode;
  /** A lede of the page's own, with its parts marked. */
  children?: ReactNode;
}

export function PageHead({ actions, value, actionsAt = "end", title, above, children, className, dim, ...lede }: PageHeadProps) {
  const on = useMediaQuery(`(max-width: ${DESKTOP_MIN_WIDTH - 1}px)`);
  const { theme } = useTheme();
  const pop = isPopTheme(theme);
  const graffiti = useGraffitiOn();
  // A plain Pop ground is the page's own colour, so it shows at once (the mock). Over doodles or a glow it fills in, as Home's does.
  const fills = !pop || graffiti;
  const host = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLElement | null>(null);
  const parts = useRef<Part[]>([]);
  const geo = useRef<PageHeadContext>({ status: 0, num: NO_HEAD_PLACE, actionsX: 0 });
  /** Where the page's first block starts at rest, in the head's px. */
  const pageTop = useRef(Infinity);
  const pinned = useRef(false);

  const apply = useCallback(() => {
    const sc = scroller.current;
    if (!sc) return;
    const ctx = geo.current;
    // A page too short to finish the fold would rest half folded, its buttons gone: there the head scrolls away with
    // the page, as a head with no number does.
    const range = pageHeadRange(ctx.num, ctx.status);
    const folds = range > 0 && sc.scrollHeight - sc.clientHeight >= range;
    if (folds !== pinned.current && host.current) {
      pinned.current = folds;
      host.current.style.position = folds ? "sticky" : "";
      host.current.style.top = folds ? `${-ctx.status}px` : "";
      // What the page scrolls to (a linked row, the field Tab moves to) lands under the bar, not behind it.
      sc.style.scrollPaddingTop = folds ? `${PAGE_HEAD.barPx + LAND_GAP}px` : "";
    }
    const p = folds ? pageHeadProgress(sc.scrollTop, range) : 0;
    for (const { el, part, place } of parts.current) {
      // At rest a part has no transform at all, so nothing inside it is placed by it.
      if (p === 0) {
        clearPart(el);
        continue;
      }
      const m = pageHeadMove(part, p, place, ctx);
      const gone = pageHeadGone(part, p, place, ctx);
      el.style.transformOrigin = "left top";
      el.style.transform = `translate(${m.x}px, ${m.y}px) scale(${m.scale})`;
      el.style.opacity = String(m.opacity);
      // Gone: out of the tab order and the screen reader too.
      el.style.visibility = gone ? "hidden" : "";
      // The buttons stay over the bar's own press.
      if (part === "actions") Object.assign(el.style, { position: "relative", zIndex: "20" });
    }
    if (ground.current) {
      const foot = pageHeadFoot(p, ctx.num, ctx.status, pageTop.current);
      ground.current.style.height = `${foot - ctx.status}px`;
      ground.current.style.opacity = p === 0 ? "0" : String(fills ? popHeaderGroundFill(p) : 1);
      ground.current.style.pointerEvents = p === 0 ? "none" : "auto";
    }
    if (line.current) line.current.style.opacity = String(pageHeadLine(p));
    // Past half folded, a press on the bar takes the page back to its top.
    if (top.current) top.current.style.display = p > PAGE_HEAD.pressFrom ? "" : "none";
  }, [fills]);

  // Where everything sits at rest: the pin and the moves off, read, back on.
  const measure = useCallback(() => {
    const h = host.current;
    const sc = scroller.current;
    if (!h || !sc) return;
    h.style.position = "relative";
    h.style.top = "";
    sc.style.scrollPaddingTop = "";
    pinned.current = false;
    for (const { el } of parts.current) clearPart(el);
    const hr = h.getBoundingClientRect();
    const cr = sc.getBoundingClientRect();
    // On the web the "status bar" is the scroller's own top, so it is above the head by the page's padding.
    // An open sheet draws the page a little smaller behind it; the boxes are read in the page's own px.
    const k = sc.offsetWidth ? cr.width / sc.offsetWidth : 1;
    const status = (cr.top - hr.top) / k - sc.scrollTop;
    const ctx: PageHeadContext = { status, num: NO_HEAD_PLACE, actionsX: hr.width / k };
    for (const entry of parts.current) {
      const r = entry.el.getBoundingClientRect();
      entry.place = { x: (r.left - hr.left) / k, y: (r.top - hr.top) / k, width: r.width / k, height: r.height / k };
      if (entry.part === "num") ctx.num = entry.place;
      if (entry.part === "actions") ctx.actionsX = hr.width / k - entry.place.width;
    }
    geo.current = ctx;
    const next = h.nextElementSibling;
    pageTop.current = next ? (next.getBoundingClientRect().top - hr.top) / k : Infinity;
    // Not pinned until apply says so.
    h.style.position = "";
    for (const el of [ground.current, top.current]) {
      if (!el) continue;
      el.style.top = `${status}px`;
      el.style.left = `${(cr.left - hr.left) / k}px`;
      el.style.width = `${sc.clientWidth}px`;
    }
    apply();
  }, [apply]);

  const watch = useRef<ResizeObserver | null>(null);
  useLayoutEffect(() => {
    const h = host.current;
    if (!on || !h) return;
    const sc = scrollParent(h);
    if (!sc) return;
    scroller.current = sc;
    sc.addEventListener("scroll", apply, { passive: true });
    // The page around the head changing its length only decides whether the head folds; its own parts are read again.
    const around = new Set<Element>([sc, ...(h.parentElement ? [h.parentElement] : [])]);
    const ro = new ResizeObserver((entries) => (entries.every((e) => around.has(e.target)) ? apply() : measure()));
    watch.current = ro;
    ro.observe(h);
    for (const el of around) ro.observe(el);
    return () => {
      sc.removeEventListener("scroll", apply);
      ro.disconnect();
      watch.current = null;
      scroller.current = null;
      for (const { el } of parts.current) clearPart(el);
      parts.current = [];
      h.style.position = "";
      h.style.top = "";
      sc.style.scrollPaddingTop = "";
      pinned.current = false;
      if (top.current) top.current.style.display = "none";
    };
  }, [on, apply, measure]);

  // The parts can change with any render (a lede that loads, buttons that swap): read them again when they did.
  useLayoutEffect(() => {
    const h = host.current;
    if (!on || !h || !scroller.current) return;
    const found = [...h.querySelectorAll<HTMLElement>("[data-head-part]")];
    if (found.length === parts.current.length && found.every((el, i) => el === parts.current[i].el)) return;
    for (const { el } of parts.current) {
      if (found.includes(el)) continue;
      clearPart(el);
      watch.current?.unobserve(el);
    }
    parts.current = found.map((el) => ({ el, part: el.dataset.headPart as PageHeadPart, place: NO_HEAD_PLACE }));
    // A part that changes size (a count going from 9 to 10) moves the ones beside it without resizing the head.
    for (const el of found) watch.current?.observe(el);
    measure();
  });

  // The look changed: draw the ground again now.
  useEffect(() => apply(), [apply]);

  const inline = lede.layout === "inline";
  const hero =
    value === undefined || value === null ? (
      actions && (
        <div data-head-part="actions" className="flex items-center justify-end gap-2">
          {actions}
        </div>
      )
    ) : inline || !actions || actionsAt === "start" ? (
      <HeroLede value={value} {...lede} trailing={actions} />
    ) : (
      <div className="flex flex-wrap items-end justify-between gap-3">
        <HeroLede value={value} {...lede} />
        <div data-head-part="actions" className="flex flex-wrap items-center gap-2">
          {actions}
        </div>
      </div>
    );

  return (
    // z-[15]: over the rows (their swipe layer is z-10), under the offline and syncing pills (sticky z-20 at the scroller's top).
    <div ref={host} data-slot="page-head" className={cn(on && "pointer-events-none z-[15] [&_[data-head-part]]:pointer-events-auto", on && IN_REACH, className)}>
      {/* The page's own ground behind the folding head: it hides the page that scrolls under the bar. */}
      {on && (
        <div ref={ground} aria-hidden data-slot="head-ground" className="absolute bg-background opacity-0">
          <div
            ref={line}
            className="absolute inset-x-0 bottom-0 opacity-0"
            style={pop ? { height: PAGE_HEAD.line.px, background: "var(--look-line)" } : { height: 1, background: "var(--border)" }}
          />
        </div>
      )}
      {/* The dim sits on the contents, never on the ground, so the folded bar stays solid. */}
      <div className={cn(on && "relative")} style={dim !== undefined ? { opacity: dim } : undefined}>
        {above && (
          <div data-head-part="fade" className="mb-4">
            {above}
          </div>
        )}
        {title && (
          <div data-head-part="fade" className="mb-1">
            {title}
          </div>
        )}
        {children ?? hero}
      </div>
      {on && (
        <button
          ref={top}
          type="button"
          aria-label="Back to the top"
          className="pointer-events-auto absolute z-10 cursor-pointer"
          style={{ display: "none", height: PAGE_HEAD.barPx }}
          onClick={() => scroller.current?.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
        />
      )}
    </div>
  );
}

function clearPart(el: HTMLElement) {
  for (const k of ["transform", "transformOrigin", "opacity", "visibility", "position", "zIndex"] as const) el.style[k] = "";
}
