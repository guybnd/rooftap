"use client";

// Hearth v2 (Pulse, H1): the Hero lede — web twin of packages/ui's HeroLede.
// A surface leads with one huge number (`.text-hero` on Home,
// `.text-hero-section` on a section page) and says what it counts beside it:
// "3 of 7 left today", "12 to buy". At most one per surface.
// `layout="inline"` is the compact head (Groceries redesign): the label and
// caption stack in a column beside the number instead of under it, and
// `trailing` (the screen's head actions) sits on the right of the same row,
// in either layout.
// `data-head-part` marks the pieces a page's folding header moves (page-head.tsx).
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { GRAPHITE_HEAD, HERO_ROLL_MS, MOTION_EASE, heroRollDirection, isMoneyText, meterSegments, themeKit } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { prefersStillMotion } from "@/lib/still-motion";
import { cn } from "@/lib/utils";
import { PopShrinkPart } from "./pop-shrink-header";

const TONE_CLASS = {
  neutral: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
} as const;

export interface HeroLedeProps {
  value: ReactNode;
  /** What the value counts, in words, set beside it. */
  label?: ReactNode;
  /** One muted line of secondary fragments under the number. */
  caption?: ReactNode;
  size?: "home" | "section";
  /** H3: the lede's own segmented meter. */
  meter?: { done: number; total: number };
  tone?: keyof typeof TONE_CLASS;
  /** "inline": label over caption beside the number, one row. Default "stacked". */
  layout?: "stacked" | "inline";
  /** Inline only: the head's actions, right-aligned on the lede's row. */
  trailing?: ReactNode;
  /** The number's size in px when a layout asks for its own (the Pop sky band header's count, core POP_SKY_BAND.numPx). */
  valuePx?: number;
  className?: string;
}

export function HeroLede({
  value,
  label,
  caption,
  size = "section",
  meter,
  tone = "neutral",
  layout = "stacked",
  trailing,
  valuePx,
  className,
}: HeroLedeProps) {
  const head = useNumberHead();
  if (head && size === "home" && layout === "stacked" && trailing == null) {
    // Graphite (kit.head "number", mock .hn): the number, its label and caption in a column beside it, the segments under both.
    const H = GRAPHITE_HEAD;
    return (
      <div className={cn("flex flex-col", className)}>
        {/* Inside Home's folding header (HOUP-760) each piece is a part of the fold; anywhere else they hold still. */}
        <h1 className="flex items-end" style={{ gap: H.label.gap }}>
          <PopShrinkPart as="span" part="num" fontPx={H.number.size} className="pointer-events-none">
            <HeroValue
              value={value}
              className={TONE_CLASS[tone]}
              style={{ fontSize: H.number.size, lineHeight: `${H.number.lineHeight}px`, fontWeight: Number(H.number.weight), letterSpacing: `${H.number.tracking}em` }}
            />
          </PopShrinkPart>
          {(label != null || caption != null) && (
            <span className="flex min-w-0 flex-1 flex-col" style={{ paddingBottom: H.label.lift }}>
              {label != null && (
                <PopShrinkPart as="span" part="label" fontPx={H.label.size} className="pointer-events-none self-start">
                  {/* Folded, the label is the mock's plain muted one (HOUP-760, the header writes --pop-label-mute): the two cross-fade. */}
                  <span className="relative block">
                    <span className="font-heading block text-foreground" style={{ opacity: "calc(1 - var(--pop-label-mute, 0))", fontSize: H.label.size, lineHeight: `${H.label.lineHeight}px`, fontWeight: Number(H.label.weight), letterSpacing: `${H.label.tracking}em` }}>
                      {label}
                    </span>
                    <span aria-hidden className="absolute inset-0 text-muted-foreground" style={{ opacity: "var(--pop-label-mute, 0)", fontSize: H.label.size, lineHeight: `${H.label.lineHeight}px`, fontWeight: 400, letterSpacing: `${H.label.tracking}em` }}>
                      {label}
                    </span>
                  </span>
                </PopShrinkPart>
              )}
              {caption != null && (
                <PopShrinkPart as="span" part="fade" className="pointer-events-none" style={{ marginTop: 3 }}>
                  <span className="tabular-nums text-muted-foreground" style={{ fontSize: H.label.caption }}>
                    {caption}
                  </span>
                </PopShrinkPart>
              )}
            </span>
          )}
        </h1>
        {meter && (
          <PopShrinkPart part="meter" className="pointer-events-none" style={{ marginTop: H.segments.top }}>
            <SegmentMeter head done={meter.done} total={meter.total} />
          </PopShrinkPart>
        )}
      </div>
    );
  }
  if (layout === "inline") {
    // The lede (number | label over caption) and the actions share one row
    // while both fit. When they don't (a phone-width window with three
    // buttons), the actions wrap to their own row instead of squeezing the
    // label to "at a…" or pushing a button off screen (HOUP-809). The h1 is
    // `display: contents` so it still names the screen (number + label) while
    // its two children land in their own grid cells beside the caption.
    const word = isWordValue(value);
    return (
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 [container-type:inline-size]", className)}>
        <div
          className="grid flex-[1_1_0%] items-center gap-x-3 font-heading text-base"
          style={{ gridTemplateColumns: `auto minmax(${ledeTextCh(label, caption)}ch, 1fr)` }}
        >
          <h1 className="contents">
            {/* A word ("Tomorrow") is far wider than a number: it scales with the head's width so the label keeps its room. */}
            <HeroValue
              value={value}
              className={cn("row-span-2 self-center", size === "home" ? "text-hero" : "text-hero-section", TONE_CLASS[tone])}
              style={word ? wordValueStyle(value as string) : undefined}
            />
            {/* A short label ("to buy") wraps to a second line before it is ever cut to "to…". */}
            {label != null && (
              <span data-head-part="label" className={cn("col-start-2 justify-self-start line-clamp-2 font-heading text-base font-semibold leading-tight text-muted-foreground", caption == null && "row-span-2")}>
                {label}
              </span>
            )}
          </h1>
          {/* The caption never widens the row: it takes the room the label leaves, so it alone never wraps the actions. */}
          {caption != null && <p data-head-part="fade" className="col-start-2 line-clamp-2 font-sans text-xs font-normal tracking-normal text-muted-foreground [contain:inline-size]">{caption}</p>}
        </div>
        {trailing != null && <div data-head-part="actions" className="ml-auto flex shrink-0 items-center gap-2">{trailing}</div>}
        {meter && <SegmentMeter className="mt-0 basis-full" done={meter.done} total={meter.total} />}
      </div>
    );
  }
  const stacked = (
    <div className={cn("flex flex-col gap-2", trailing == null ? className : "min-w-0 flex-1")}>
      <h1 className="flex flex-wrap items-baseline gap-x-2.5">
        <HeroValue
          value={value}
          className={cn(size === "home" ? "text-hero" : "text-hero-section", TONE_CLASS[tone])}
          // The section step's line height to size ratio (62 / 64), kept at a size of the layout's own.
          style={valuePx ? { fontSize: valuePx, lineHeight: `${Math.round((valuePx * 62) / 64)}px` } : undefined}
        />
        {label != null && <span data-head-part="label" className="font-heading text-base font-semibold text-muted-foreground">{label}</span>}
      </h1>
      {meter && <SegmentMeter done={meter.done} total={meter.total} />}
      {caption != null && <p data-head-part="fade" className="text-xs text-muted-foreground">{caption}</p>}
    </div>
  );
  if (trailing == null) return stacked;
  // The screen's head actions sit top right, beside the number.
  return (
    <div className={cn("flex items-start gap-3", className)}>
      {stacked}
      <div data-head-part="actions" className="flex shrink-0 items-center gap-2 pt-2">{trailing}</div>
    </div>
  );
}

/** A word value ("Tomorrow", "Tonight"), not a count or an amount. */
export function isWordValue(value: ReactNode): boolean {
  return typeof value === "string" && /\p{L}{3,}/u.test(value) && !/\d/.test(value) && !isMoneyText(value);
}

/**
 * The room the inline head keeps for its words, in ch of the label's size:
 * enough for the label and the caption on two lines each, and never less than
 * the label's longest word, at most 14ch. ch is measured in the label's own
 * heading face (the grid wears font-heading). Rich (non-string) words keep 6ch.
 */
const LEDE_TEXT_MAX_CH = 14;

export function ledeTextCh(label: ReactNode, caption: ReactNode): number {
  const words = (t: ReactNode, scale: number) => {
    if (t == null) return 0;
    if (typeof t !== "string" && typeof t !== "number") return 6;
    const text = String(t);
    const longest = Math.max(0, ...text.split(/\s+/).map((w) => w.length));
    return Math.ceil(Math.max(longest, Math.ceil(text.length / 2) + 1) * scale);
  };
  // The caption is text-xs (12 px) under a text-base (16 px) label. Capped so
  // a long label (a Rewards search typed into it) clamps instead of making the
  // head wider than the page.
  return Math.min(LEDE_TEXT_MAX_CH, Math.max(4, words(label, 1), words(caption, 0.75)));
}

/**
 * A word Hero in the inline head takes at most half the head's width: its size
 * follows the head's width and the word's length (about 0.66 em a letter in the
 * widest heading face, Pop), from 24 px up to the number's own 64 px.
 * "Wednesday" in Pop at 360 px no longer pushes its words off screen (HOUP-817).
 */
export function wordValueStyle(word: string): CSSProperties {
  const em = Math.max(4, word.length) * 0.66;
  return { fontSize: `clamp(1.5rem, calc(50cqi / ${em.toFixed(2)}), 4rem)`, lineHeight: 1 };
}

/**
 * The Hero number. When it changes from one number to another it rolls like
 * an odometer (Hearth §8 "Hero roll", core heroRollDirection): counting down,
 * the new number drops in from above and the old one falls away; counting
 * up, the reverse. Words, the first render and still motion just show.
 */
function HeroValue({ value, className, style }: { value: ReactNode; className: string; style?: CSSProperties }) {
  const [shown, setShown] = useState(value);
  const [leaving, setLeaving] = useState<{ value: ReactNode; dir: -1 | 1; at: number } | null>(null);
  const inRef = useRef<HTMLSpanElement>(null);
  const outRef = useRef<HTMLSpanElement>(null);
  // A new value replaces the shown one in this render; a number to a number rolls.
  if (value !== shown) {
    const dir = heroRollDirection(shown, value);
    setShown(value);
    setLeaving(dir !== 0 && !prefersStillMotion() ? { value: shown, dir, at: Date.now() } : null);
  }
  useLayoutEffect(() => {
    if (!leaving) return;
    const opts = { duration: HERO_ROLL_MS, easing: MOTION_EASE.out };
    const a = inRef.current?.animate?.([{ transform: `translateY(${leaving.dir * 100}%)` }, { transform: "translateY(0)" }], opts);
    const b = outRef.current?.animate?.([{ transform: "translateY(0)" }, { transform: `translateY(${-leaving.dir * 100}%)` }], { ...opts, fill: "forwards" });
    const done = () => setLeaving((now) => (now === leaving ? null : now));
    if (b) b.onfinish = done;
    else done();
    return () => {
      a?.cancel();
      b?.cancel();
    };
  }, [leaving]);
  return (
    <span data-head-part="num" data-money={isMoneyText(shown) ? "" : undefined} className={cn("relative inline-block tabular-nums", leaving && "overflow-hidden", className)} style={style}>
      <span ref={inRef} className="inline-block">
        {shown}
      </span>
      {leaving && (
        <span ref={outRef} aria-hidden className="absolute left-0 top-0 inline-block">
          {leaving.value}
        </span>
      )}
    </span>
  );
}

/**
 * H3 meter for a lede: one 3px segment per item, finished ones in coral. The
 * empty ones stay visible as a faint track with clear gaps between them, so
 * the meter reads as segments from the first item, not as one line. A
 * segment that fills sweeps the coral in from its left edge at slow (an undo
 * retreats it at fast); transform only, and reduced motion collapses the
 * --motion-* tokens to 0ms. Mounting never animates, only a change does.
 * `tone="success"` is the checklist meter (Hearth colour roles: checklist
 * meters are success), as on the Now card.
 */
export function SegmentMeter({
  done,
  total,
  max = 10,
  tone = "primary",
  className,
  style,
  head: inHead,
}: {
  done: number;
  total: number;
  max?: number;
  tone?: "primary" | "success";
  className?: string;
  style?: CSSProperties;
  /** The head of Home's own meter: drawn raised under a theme with the number head (Graphite). */
  head?: boolean;
}) {
  const raised = useNumberHead() && !!inHead;
  const { count, filled } = meterSegments(done, total, raised ? GRAPHITE_HEAD.segments.max : max);
  if (count === 0) return null;
  if (raised) {
    // Graphite (mock .segs): raised, sunk-in segments; the next one to fill pulses (kit-css.ts kit-seg-next).
    const G = GRAPHITE_HEAD.segments;
    return (
      <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={`${done} of ${total} done`} data-slot="segment-meter" className={cn("flex", className)} style={{ gap: G.gap, ...style }}>
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className="relative flex-1 overflow-hidden" style={{ height: G.height, borderRadius: G.radius, background: G.track, boxShadow: G.inset }}>
            <span
              className={cn(
                "absolute inset-0 origin-left transition-transform",
                tone === "success" ? "bg-success" : "bg-primary",
                i < filled ? "scale-x-100 duration-[var(--motion-slow)] ease-[var(--motion-ease-out)]" : "scale-x-0 duration-[var(--motion-fast)] ease-[var(--motion-ease-out)]"
              )}
            />
            {i === filled && <span aria-hidden className={cn("kit-seg-next absolute inset-0", tone === "success" ? "bg-success" : "bg-primary")} />}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-label={`${done} of ${total} done`}
      data-slot="segment-meter"
      data-head-part="fade"
      className={cn("flex max-w-sm gap-1.5", className)}
    >
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="relative h-[3px] flex-1 overflow-hidden rounded-full bg-foreground/15">
          <span
            className={cn(
              "absolute inset-0 origin-left rounded-full transition-transform",
              tone === "success" ? "bg-success" : "bg-primary",
              i < filled
                ? "scale-x-100 duration-[var(--motion-slow)] ease-[var(--motion-ease-out)]"
                : "scale-x-0 duration-[var(--motion-fast)] ease-[var(--motion-ease-out)]"
            )}
          />
        </span>
      ))}
    </div>
  );
}

/** Whether this theme wears the number head (core themeKit head "number": Graphite). */
function useNumberHead(): boolean {
  const { theme } = useTheme();
  return themeKit(theme).head === "number";
}
