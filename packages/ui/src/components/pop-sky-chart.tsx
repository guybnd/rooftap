// Pop, folded Home header (HOUP-750, chart A): the plain chart of the next
// hours that grows out to the left of the bare temperature as the header
// folds. Geometry and colours are core POP_SKY_CHART (the pick page's mock).
import * as React from 'react';
import Svg, { Circle, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { POP_SKY_CHART, popSkyChart, type PopSkyChartHours, type PopSkyChartLook } from '@homeup/core';

export interface PopSkyChartProps {
  hours: PopSkyChartHours | undefined;
  /** The page's ink: the line, the dot and the labels. */
  ink: string;
  width?: number;
  height?: number;
  /** Drawn at this size (the chart scaled up whole: lines and labels too). Defaults to width and height. */
  drawWidth?: number;
  drawHeight?: number;
  /** The theme's chart look (Graphite's: core GRAPHITE_SKY_CHART). */
  look?: PopSkyChartLook;
}

/** Draws nothing when fewer than two hours are known. */
export function PopSkyChart({ hours, ink, look = POP_SKY_CHART, width = look.width, height = look.height, drawWidth, drawHeight }: PopSkyChartProps) {
  const chart = React.useMemo(() => popSkyChart(hours, width, height, look), [hours, width, height, look]);
  if (!chart) return null;
  const c = look;
  const first = chart.points[0];
  const labelY = height - 1;
  // Two texts, not two spans: on Android react-native-svg drew the bold span as a speck. The phone loads
  // Geist by weight name (apps/mobile _layout), so each text names its own face.
  const temp = `${chart.end.tempC}°`;
  const tempW = (temp.length - 1) * c.label * 0.62 + c.label * 0.42;
  return (
    <Svg width={drawWidth ?? width} height={drawHeight ?? height} viewBox={`0 0 ${width} ${height}`}>
      {chart.band ? (
        <Rect x={chart.band.x} y={0} width={chart.band.width} height={chart.band.height} rx={c.bandRadius} fill={c.bandFill} opacity={c.bandOpacity} />
      ) : null}
      <Polyline
        points={chart.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
        fill="none"
        stroke={ink}
        strokeWidth={c.line}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <Circle cx={first.x} cy={first.y} r={c.dot} fill={c.dotFill} stroke={c.dotRing > 0 ? ink : undefined} strokeWidth={c.dotRing} />
      <SvgText x={first.x} y={labelY} fontSize={c.label} fontFamily="Geist_500Medium" fill={ink} opacity={c.labelOpacity}>
        Now
      </SvgText>
      {chart.rainX !== null ? (
        <SvgText x={chart.rainX} y={labelY} fontSize={c.label} fontFamily="Geist_500Medium" textAnchor="middle" fill={c.rainInk}>
          rain
        </SvgText>
      ) : null}
      <SvgText x={chart.end.x - tempW - c.label * 0.3} y={labelY} fontSize={c.label} fontFamily="Geist_500Medium" textAnchor="end" fill={ink} opacity={c.labelOpacity}>
        {chart.end.hour}
      </SvgText>
      <SvgText x={chart.end.x} y={labelY} fontSize={c.label} fontFamily="Geist_700Bold" textAnchor="end" fill={ink}>
        {temp}
      </SvgText>
    </Svg>
  );
}
