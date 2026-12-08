"use client";

// Web twin of packages/ui's WeatherPill: the weather as one raised pill in the
// head of Home under Graphite (mock phone.css .wx): the sky's icon in the costs
// hue, the temperature and a short headline. Tapping it opens the hourly
// ribbon, as the weather does on every theme.
import type { LucideIcon } from "lucide-react";
import { GRAPHITE_HEAD, sectionHue } from "@homeup/core";

export function WeatherPill({
  Icon,
  temp,
  headline,
  label,
  onToggle,
  open,
}: {
  Icon: LucideIcon;
  temp: number;
  headline: string;
  label: string;
  onToggle?: () => void;
  open?: boolean;
}) {
  const W = GRAPHITE_HEAD.weather;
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
  const cls = "inline-flex min-w-0 items-center rounded-full bg-card shadow-[var(--soft-drop-m)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const a11y = `${temp} degrees, ${label}. ${headline}`;
  if (!onToggle) return <span role="group" className={cls} style={style} aria-label={a11y}>{body}</span>;
  return (
    <button type="button" onClick={onToggle} aria-expanded={!!open} aria-controls="home-day-ribbon" aria-label={`${a11y}. ${open ? "Hide" : "Show"} the hourly forecast`} className={cls} style={style}>
      {body}
    </button>
  );
}
