"use client";

// Pop, folded Home header (HOUP-750, Guy picked chart A, Dec 8): the weather
// sticker fades into its bare icon and temperature, flush right, and a plain
// chart of the next hours grows out to its left. Web twin of
// packages/ui/src/components/pop-sky-fold.tsx. The header (pop-shrink-header)
// writes the fold into CSS variables on the scroll event, so nothing here
// renders while the page scrolls. Sizes are drawn 1 / POP_HEADER.sky.scale
// larger: the sky part is scaled down that much at the end of the fold.

import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { POP_HEADER, POP_SKY_CHART, popSkyChart, type PopSkyChartHours } from "@homeup/core";
import { usePopSkyChartWidth } from "./pop-shrink-header";

const UP = 1 / POP_HEADER.sky.scale;

/** The chart of the next hours (core POP_SKY_CHART, the pick page's mock), drawn `scale` times its size. */
export function PopSkyChart({ hours, ink, scale = 1, width = POP_SKY_CHART.width }: { hours: PopSkyChartHours | undefined; ink: string; scale?: number; width?: number }) {
  const c = POP_SKY_CHART;
  const chart = popSkyChart(hours, width, c.height);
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
      <circle cx={first.x} cy={first.y} r={c.dot} fill={c.dotFill} stroke={ink} strokeWidth={c.dotRing} />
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
export function PopSkyFold({ children, Icon, tempC, hours, ink }: { children: ReactNode; Icon: LucideIcon; tempC: number; hours: PopSkyChartHours | undefined; ink: string }) {
  const c = POP_SKY_CHART;
  const chartW = usePopSkyChartWidth();
  return (
    <div className="relative">
      <div style={{ opacity: "calc(1 - var(--pop-sky-out, 0))", visibility: "var(--pop-sky-sticker, visible)" as CSSProperties["visibility"] }}>{children}</div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 flex items-center"
        style={{ opacity: "var(--pop-sky-bare, 0)", gap: c.gap * UP, color: ink }}
      >
        {hours ? (
          <div className="relative overflow-hidden" style={{ height: c.height * UP, width: `calc(var(--pop-sky-grow, 0) * ${chartW * UP}px)` }}>
            <div className="absolute right-0 top-0">
              <PopSkyChart hours={hours} ink={ink} scale={UP} width={chartW} />
            </div>
          </div>
        ) : null}
        <span className="flex items-center" style={{ gap: c.tempGap * UP }}>
          <Icon style={{ width: c.iconPx * UP, height: c.iconPx * UP }} aria-hidden />
          <span className="tabular-nums" style={{ fontFamily: "var(--pop-font)", fontSize: c.tempPx * UP, lineHeight: 1.15 }}>
            {Math.round(tempC)}°
          </span>
        </span>
      </div>
    </div>
  );
}
