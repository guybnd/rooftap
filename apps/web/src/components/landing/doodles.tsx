"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { popGraffitiShape } from "@homeup/core";
import { GraffitiParts } from "@/components/ui/graffiti-parts";
import styles from "./landing.module.css";

/*
 * Marker doodles down the whole front page (Guy's pick B, Dec 10: "the
 * graffiti should draw across the entire page instead of just the hero").
 * Each section gets doodles in its side margins, in its own colours (--pc,
 * --ac, --ink from the look's tokens), about one every 650 px, sides
 * alternating. The story stage carries a pair that stays with it. Each
 * doodle draws in when it scrolls into view; with reduced motion it is
 * simply there. Shapes, sizes and places are the mock's own (doodmock.mjs);
 * the shapes live in core (pop-graffiti.ts), shared with the app's pages.
 */

/** The site's colours for a doodle: the section's own, from the look's tokens. */
const SITE_COLORS = { page: "var(--pc)", accent: "var(--ac)", ink: "var(--ink)" } as const;

/** One doodle every this many pixels of section height. */
export const DOODLE_EVERY = 650;

/** How many doodles a section of this height gets: at least one. */
export function doodleCount(height: number): number {
  return Math.max(1, Math.round(height / DOODLE_EVERY));
}

/** The k-th doodle of the section at `seed`: its side and its shape. */
export function doodleAt(seed: number, k: number): { side: "left" | "right"; shape: number } {
  return { side: (seed + k) % 2 ? "right" : "left", shape: (seed + k) % 4 };
}

/** Draws each doodle in once it scrolls into view. */
function useDrawIn(root: React.RefObject<HTMLElement | null>, count: number) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const svgs = [...el.querySelectorAll<SVGSVGElement>(`.${styles.doodle}`)];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.removeAttribute("data-wait");
          e.target.setAttribute("data-drawn", "");
          io.unobserve(e.target);
        }
      },
      { threshold: 0.2 },
    );
    for (const s of svgs) {
      if (s.hasAttribute("data-drawn") || s.hasAttribute("data-wait")) continue;
      // A doodle already on screen stays drawn; the rest wait for the scroll.
      const r = s.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) {
        s.setAttribute("data-drawn", "");
        continue;
      }
      s.setAttribute("data-wait", "");
      io.observe(s);
    }
    return () => {
      io.disconnect();
      // Waiting doodles are observed again on the next run.
      for (const s of svgs) s.removeAttribute("data-wait");
    };
  }, [root, count]);
}

function Doodle({ side, shape, style }: { side: "left" | "right"; shape: number; style?: CSSProperties }) {
  return (
    <svg className={styles.doodle} data-side={side} viewBox="0 0 210 250" style={style} aria-hidden="true">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <GraffitiParts parts={popGraffitiShape(side, shape)} colors={SITE_COLORS} />
      </g>
    </svg>
  );
}

/**
 * Doodles in a section's side margins. Put it first inside a section; the
 * section gets `position: relative` and its own stacking layer from
 * `.doodled` so the doodles sit behind its content. `seed` is the section's
 * place on the page, so neighbours start on different sides.
 */
export function MarginDoodles({ seed }: { seed: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setCount(doodleCount(el.offsetHeight)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useDrawIn(ref, count);
  return (
    <div ref={ref} className={styles.marginDoodles} aria-hidden="true">
      {Array.from({ length: count }, (_, k) => {
        const at = doodleAt(seed, k);
        return <Doodle key={k} {...at} style={{ "--k": k } as CSSProperties} />;
      })}
    </div>
  );
}

/** The story stage's own pair, one high on the left, one low on the right. */
export function StageDoodles({ seed = 0 }: { seed?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useDrawIn(ref, 2);
  return (
    <div ref={ref} className={styles.stageDoodles} aria-hidden="true">
      <Doodle side="left" shape={(seed + 2) % 4} />
      <Doodle side="right" shape={(seed + 3) % 4} />
    </div>
  );
}
