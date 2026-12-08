// Pop: a hatched surface. Thin diagonal lines over a pale ground, the way
// the mocks draw a place where something was or is about to be: the part of
// a meter still to come, and the tray a peeled row shows its commands on.
// It is drawn, never interactive, so it carries no accessibility of its own.
import * as React from 'react';
import { View, type ViewStyle } from 'react-native';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';
import { VAPOR } from '@homeup/core';

// The lines: 1.5 px wide, tilted 35 degrees, 5.5 px apart along the row as first drawn
// (ninety tilted Views, 4 px gap). One SVG pattern draws the same lines as one view, so
// every peeling row can keep its tray mounted.
const LINE = 1.5;
const TILT = 35;
const PERIOD = (LINE + 4) * Math.cos((TILT * Math.PI) / 180);
let ids = 0;

export interface PopHatchProps {
  night?: boolean;
  /** The ground under the lines. Leave it out for the lines alone. */
  fill?: string;
  style?: ViewStyle;
}

/** Fills its parent. Give the parent `overflow: 'hidden'` and a radius. */
export function PopHatch({ night, fill, style }: PopHatchProps) {
  const [id] = React.useState(() => `pop-hatch-${++ids}`);
  const ink = night ? 'rgba(234,220,255,0.35)' : 'rgba(22,22,22,0.28)';
  return (
    <View
      pointerEvents="none"
      style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden', backgroundColor: fill ?? (night ? VAPOR.panel : '#FFFFFF') }, style]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={id} patternUnits="userSpaceOnUse" width={PERIOD} height={PERIOD} patternTransform={`rotate(${TILT})`}>
            <Rect x={0} y={0} width={LINE} height={PERIOD} fill={ink} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
