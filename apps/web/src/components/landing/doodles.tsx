"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import styles from "./landing.module.css";

/*
 * Marker doodles down the whole front page (Guy's pick B, Dec 10: "the
 * graffiti should draw across the entire page instead of just the hero").
 * Each section gets doodles in its side margins, in its own colours (--pc,
 * --ac, --ink from the look's tokens), about one every 650 px, sides
 * alternating. The story stage carries a pair that stays with it. Each
 * doodle draws in when it scrolls into view; with reduced motion it is
 * simply there. Shapes, sizes and places are the mock's own (doodmock.mjs).
 */

/** Left-margin shapes, in a 210 x 250 box. */
const LEFT: ReactNode[] = [
  <>
    <path d="M20 150 L90 80 L160 150" stroke="var(--pc)" strokeWidth="22" />
    <path d="M24 158 L94 88 L164 158" stroke="var(--ink)" strokeWidth="3" />
    <circle cx="92" cy="196" r="12" fill="var(--ac)" stroke="var(--ink)" strokeWidth="3" />
  </>,
  <>
    <path d="M10 120 q30 -36 60 0 t60 0 t60 0" stroke="var(--pc)" strokeWidth="9" />
    <path d="M60 200 l22 22 M82 200 l-22 22" stroke="var(--ink)" strokeWidth="5" />
  </>,
  <>
    <path d="M20 60 l130 -16 M14 82 l150 -18 M30 102 l100 -12" stroke="var(--ac)" strokeWidth="12" opacity="0.85" />
    <circle cx="60" cy="190" r="9" fill="var(--pc)" />
    <circle cx="90" cy="214" r="5" fill="var(--ink)" />
  </>,
  <>
    <path d="M30 60 C 90 10, 160 30, 170 100" stroke="var(--ink)" strokeWidth="5" />
    <path d="M152 84 L172 104 L184 78" stroke="var(--ink)" strokeWidth="5" />
    <circle cx="50" cy="180" r="12" fill="var(--ac)" stroke="var(--ink)" strokeWidth="3" />
  </>,
];

/** Right-margin shapes, in the same box. */
const RIGHT: ReactNode[] = [
  <>
    <path d="M40 70 l24 24 M64 70 l-24 24" stroke="var(--pc)" strokeWidth="6" />
    <path d="M20 230 L110 140 L200 230" stroke="var(--ac)" strokeWidth="34" opacity="0.6" />
    <path d="M24 236 L114 146 L204 236" stroke="var(--ink)" strokeWidth="3" opacity="0.5" />
  </>,
  <>
    <circle cx="120" cy="60" r="14" fill="var(--ac)" stroke="var(--ink)" strokeWidth="3" />
    <path d="M30 190 l120 -16 M24 210 l140 -18" stroke="var(--pc)" strokeWidth="11" opacity="0.8" />
  </>,
  <>
    <path d="M40 120 L110 50 L180 120" stroke="var(--pc)" strokeWidth="20" />
    <path d="M44 128 L114 58 L184 128" stroke="var(--ink)" strokeWidth="3" />
    <path d="M60 210 q20 -24 40 0 t40 0" stroke="var(--ac)" strokeWidth="8" />
  </>,
  <>
    <path d="M20 90 q30 -36 60 0 t60 0 t60 0" stroke="var(--ac)" strokeWidth="10" opacity="0.85" />
    <path d="M120 190 l22 22 M142 190 l-22 22" stroke="var(--ink)" strokeWidth="5" />
    <circle cx="60" cy="200" r="8" fill="var(--pc)" />
  </>,
];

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
        {(side === "left" ? LEFT : RIGHT)[shape]}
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
