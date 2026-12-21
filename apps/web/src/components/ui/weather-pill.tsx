"use client";

// Web twin of packages/ui's WeatherPill: the weather as one raised pill in the
// head of Home under Graphite (mock phone.css .wx): the sky's icon in the costs
// hue, the temperature and a short headline. Tapping it opens the hourly
// ribbon, as the weather does on every theme.
import { useLayoutEffect, useRef, useState } from "react";
import type { IconComponent } from "@/components/ui/icons";
import { GRAPHITE_HEAD, GRAPHITE_WEATHER_FILL, sectionHue, springCss } from "@homeup/core";

/**
 * The pill replacing its waiting place grows from the place's width to its own
 * on the number spring while the forecast fades in, instead of snapping wider
 * (phone twin: packages/ui WeatherPill `grow`, HOUP-764).
 */
function useFillGrow<T extends HTMLElement>(grow: boolean | undefined) {
  const ref = useRef<T>(null);
  const [once] = useState(() => !!grow);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!once || !el || typeof el.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // offsetWidth ignores the fold's scale, so the end width is the pill's own.
    const to = el.offsetWidth;
    const from = GRAPHITE_HEAD.weather.waitWidth;
    if (to <= from) return;
    const { ms, easing } = springCss(GRAPHITE_WEATHER_FILL.spring);
    const grows = el.animate([{ maxWidth: `${from}px` }, { maxWidth: `${to}px` }], { duration: ms, easing });
    const fades = Array.from(el.children).map((c) =>
      c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: GRAPHITE_WEATHER_FILL.fadeMs, delay: GRAPHITE_WEATHER_FILL.fadeDelayMs, easing: "ease-out", fill: "backwards" }),
    );
    return () => {
      grows.cancel();
      fades.forEach((f) => f.cancel());
    };
  }, [once]);
  return ref;
}

/** The pill's place while the weather loads (phone twin: packages/ui WeatherPillPlace, HOUP-764). */
export function WeatherPillPlace() {
  const W = GRAPHITE_HEAD.weather;
  return <span role="status" aria-label="Loading the weather" className="inline-flex shrink rounded-full bg-card shadow-[var(--soft-drop-m)]" style={{ height: W.height, width: W.waitWidth }} />;
}

export function WeatherPill({
  Icon,
  temp,
  headline,
  label,
  onToggle,
  open,
  grow,
}: {
  Icon: IconComponent;
  temp: number;
  headline: string;
  label: string;
  onToggle?: () => void;
  open?: boolean;
  /** The pill replaces its waiting place: grow out of it (HOUP-764). Read once, on mount. */
  grow?: boolean;
}) {
  const W = GRAPHITE_HEAD.weather;
  const spanRef = useFillGrow<HTMLSpanElement>(grow);
  const buttonRef = useFillGrow<HTMLButtonElement>(grow);
  const body = (
    <>
      <span data-hue={sectionHue("costs")} className="flex" style={{ color: "var(--hue-glyph)" }}>
        <Icon aria-hidden style={{ width: W.icon, height: W.icon }} />
      </span>
      <span className="font-semibold tabular-nums text-foreground" style={{ fontSize: W.temp }}>
        {temp}°
      </span>
      <span className="truncate font-medium text-muted-foreground" style={{ fontSize: W.headline }}>
        {headline}
      </span>
    </>
  );
  const style = { height: W.height, paddingLeft: W.padLeft, paddingRight: W.padRight, gap: W.gap };
  const cls = "inline-flex min-w-0 items-center overflow-hidden rounded-full bg-card shadow-[var(--soft-drop-m)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const a11y = `${temp} degrees, ${label}. ${headline}`;
  if (!onToggle) return <span ref={spanRef} role="group" className={cls} style={style} aria-label={a11y}>{body}</span>;
  return (
    <button ref={buttonRef} type="button" onClick={onToggle} aria-expanded={!!open} aria-controls="home-day-ribbon" aria-label={`${a11y}. ${open ? "Hide" : "Show"} the hourly forecast`} className={cls} style={style}>
      {body}
    </button>
  );
}
