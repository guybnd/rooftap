"use client";

// Pop, folded Home header (HOUP-750, Guy picked chart A, Dec 8): the weather
// sticker fades into its bare icon and temperature, flush right, and a plain
// chart of the next hours grows out to its left. Web twin of
// packages/ui/src/components/pop-sky-fold.tsx. The header (pop-shrink-header)
// writes the fold into CSS variables on the scroll event, so nothing here
// renders while the page scrolls. Sizes are drawn 1 / POP_HEADER.sky.scale
// larger: the sky part is scaled down that much at the end of the fold.

import type { CSSProperties, ReactNode } from "react";
import type { IconComponent } from "@/components/ui/icons";
import { POP_HEADER, POP_SKY_CHART, popSkyChart, type PopSkyChartHours, type PopSkyChartLook } from "@homeup/core";
import { usePopSkyChartWidth, usePopSkyFoldLook } from "./pop-shrink-header";

/** Pop's sky part shrinks at the end of the fold, so its insides are drawn that much larger. Graphite's keeps its size. */
const POP_UP = 1 / POP_HEADER.sky.scale;

/** The chart of the next hours (core POP_SKY_CHART, the pick page's mock), drawn `scale` times its size. */
export function PopSkyChart({
  hours,
  ink,
  scale = 1,
  look = POP_SKY_CHART,
  width = look.width,
}: {
  hours: PopSkyChartHours | undefined;
  ink: string;
  scale?: number;
  /** The theme's chart look (Graphite's: core GRAPHITE_SKY_CHART). */
  look?: PopSkyChartLook;
  width?: number;
}) {
  const c = look;
  const chart = popSkyChart(hours, width, c.height, c);
  if (!chart) return null;
  const first = chart.points[0];
  const y = c.height - 1;
  return (
    <svg width={width * scale} height={c.height * scale} viewBox={`0 0 ${width} ${c.height}`} aria-hidden className="block">
      {chart.band ? <rect x={chart.band.x} y={0} width={chart.band.width} height={chart.band.height} rx={c.bandRadius} fill={c.bandFill} opacity={c.bandOpacity} /> : null}
      <polyline
        points={chart.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}
        fill="none"
        stroke={ink}
        strokeWidth={c.line}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={first.x} cy={first.y} r={c.dot} fill={c.dotFill} stroke={c.dotRing > 0 ? ink : undefined} strokeWidth={c.dotRing} />
      <text x={first.x} y={y} fontSize={c.label} fontFamily="Geist, system-ui, sans-serif" fill={ink} opacity={c.labelOpacity}>
        Now
      </text>
      {chart.rainX !== null ? (
        <text x={chart.rainX} y={y} fontSize={c.label} fontFamily="Geist, system-ui, sans-serif" textAnchor="middle" fill={c.rainInk}>
          rain
        </text>
      ) : null}
      <text x={chart.end.x} y={y} fontSize={c.label} fontFamily="Geist, system-ui, sans-serif" textAnchor="end" fill={ink}>
        <tspan fillOpacity={c.labelOpacity}>{`${chart.end.hour} `}</tspan>
        <tspan fontWeight={700}>{`${chart.end.tempC}°`}</tspan>
      </text>
    </svg>
  );
}

/** The sticker, and its bare temperature with the chart for when the header is folded. */
export function PopSkyFold({
  children,
  Icon,
  tempC,
  hours,
  ink,
  iconInk,
  faceStyle,
  endScale,
}: {
  children: ReactNode;
  Icon: IconComponent;
  tempC: number;
  hours: PopSkyChartHours | undefined;
  ink: string;
  /** The bare icon's colour when it is not the ink (Graphite's sun). */
  iconInk?: string;
  /** The bare temperature's face (Pop's by default). */
  faceStyle?: CSSProperties;
  /** The sky part's scale at the end of the fold, when it is not the sticker's (the sky band's weather, HOUP-842). */
  endScale?: number;
}) {
  const { look: c, graphite } = usePopSkyFoldLook();
  const UP = graphite ? 1 : endScale ? 1 / endScale : POP_UP;
  const band = !graphite && !!endScale;
  const chartW = usePopSkyChartWidth();
  return (
    <div className="relative min-w-0">
      {/* The sky band's weather (endScale set) stays in view the whole fold: its band face hands over to the bare one in place, and only the chart fades in as it grows (HOUP-842, the F1 mock). */}
      <div
        style={
          band
            ? { opacity: "calc(1 - var(--pop-band-swap, 0))" }
            : { opacity: "calc(1 - var(--pop-sky-out, 0))", visibility: "var(--pop-sky-sticker, visible)" as CSSProperties["visibility"] }
        }
      >
        {children}
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 flex items-center"
        style={{ opacity: band ? 1 : "var(--pop-sky-bare, 0)", gap: c.gap * UP, color: ink }}
      >
        {hours ? (
          <div
            className="relative overflow-hidden"
            style={{ height: c.height * UP, width: `calc(var(--pop-sky-grow, 0) * ${chartW * UP}px)`, opacity: band ? "var(--pop-sky-grow, 0)" : 1 }}
          >
            <div className="absolute right-0 top-0">
              <PopSkyChart hours={hours} ink={ink} look={c} scale={UP} width={chartW} />
            </div>
          </div>
        ) : null}
        <span className="flex items-center" style={{ gap: c.tempGap * UP, opacity: band ? "var(--pop-band-swap, 0)" : 1 }}>
          <Icon style={{ width: c.iconPx * UP, height: c.iconPx * UP, color: iconInk }} aria-hidden />
          <span className="tabular-nums" style={{ fontFamily: "var(--pop-font)", ...faceStyle, fontSize: c.tempPx * UP, lineHeight: 1.15 }}>
            {Math.round(tempC)}°
          </span>
        </span>
      </div>
    </div>
  );
}
