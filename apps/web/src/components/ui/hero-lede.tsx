"use client";

// Hearth v2 (Pulse, H1): the Hero lede — web twin of packages/ui's HeroLede.
// A surface leads with one huge number (`.text-hero` on Home,
// `.text-hero-section` on a section page) and says what it counts beside it:
// "3 of 7 left today", "12 to buy". At most one per surface.
// `layout="inline"` is the compact head (Groceries redesign): the label and
// caption stack in a column beside the number instead of under it, and
// `trailing` (the screen's head actions) sits on the right of the same row,
// in either layout.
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

export function HeroLede({
  value,
  label,
  caption,
  size = "section",
  meter,
  tone = "neutral",
  layout = "stacked",
  trailing,
  className,
}: {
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
  className?: string;
}) {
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
    // One grid row: number | label over caption | actions. The h1 is
    // `display: contents` so it still names the screen (number + label) while
    // its two children land in their own grid cells beside the caption.
    return (
      <div className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3", className)}>
        <h1 className="contents">
          <HeroValue value={value} className={cn("row-span-2 self-center", size === "home" ? "text-hero" : "text-hero-section", TONE_CLASS[tone])} />
          {/* A short label ("to buy") wraps to a second line before it is ever cut to "to…". */}
          {label != null && (
            <span className={cn("col-start-2 line-clamp-2 font-heading text-base font-semibold leading-tight text-muted-foreground", caption == null && "row-span-2")}>
              {label}
            </span>
          )}
        </h1>
        {caption != null && <p className="col-start-2 line-clamp-2 text-xs text-muted-foreground">{caption}</p>}
        {trailing != null && <div className="col-start-3 row-span-2 row-start-1 flex items-center gap-2">{trailing}</div>}
        {meter && <SegmentMeter className="col-span-3 mt-2" done={meter.done} total={meter.total} />}
      </div>
    );
  }
  const stacked = (
    <div className={cn("flex flex-col gap-2", trailing == null ? className : "min-w-0 flex-1")}>
      <h1 className="flex flex-wrap items-baseline gap-x-2.5">
        <HeroValue value={value} className={cn(size === "home" ? "text-hero" : "text-hero-section", TONE_CLASS[tone])} />
        {label != null && <span className="font-heading text-base font-semibold text-muted-foreground">{label}</span>}
      </h1>
      {meter && <SegmentMeter done={meter.done} total={meter.total} />}
      {caption != null && <p className="text-xs text-muted-foreground">{caption}</p>}
    </div>
  );
  if (trailing == null) return stacked;
  // The screen's head actions sit top right, beside the number.
  return (
    <div className={cn("flex items-start gap-3", className)}>
      {stacked}
      <div className="flex shrink-0 items-center gap-2 pt-2">{trailing}</div>
    </div>
  );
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
    <span data-money={isMoneyText(shown) ? "" : undefined} className={cn("relative inline-block tabular-nums", leaving && "overflow-hidden", className)} style={style}>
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
