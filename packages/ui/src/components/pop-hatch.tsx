// Pop: a hatched surface. Thin diagonal lines over a pale ground, the way
// the mocks draw a place where something was or is about to be: the part of
// a meter still to come, and the tray a peeled row shows its commands on.
// It is drawn, never interactive, so it carries no accessibility of its own.
import * as React from 'react';
import { View, type ViewStyle } from 'react-native';
import { VAPOR } from '@homeup/core';

const STRIPES = Array.from({ length: 90 }, (_, i) => i);
const ROW: ViewStyle = { position: 'absolute', top: -8, bottom: -8, left: -8, flexDirection: 'row', gap: 4 };

export interface PopHatchProps {
  night?: boolean;
  /** The ground under the lines. Leave it out for the lines alone. */
  fill?: string;
  style?: ViewStyle;
}

/** Fills its parent. Give the parent `overflow: 'hidden'` and a radius. */
export function PopHatch({ night, fill, style }: PopHatchProps) {
  const stripe: ViewStyle = React.useMemo(
    () => ({ width: 1.5, height: '100%', backgroundColor: night ? 'rgba(234,220,255,0.35)' : 'rgba(22,22,22,0.28)', transform: [{ rotate: '35deg' }] }),
    [night]
  );
  return (
    <View
      pointerEvents="none"
      style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden', backgroundColor: fill ?? (night ? VAPOR.panel : '#FFFFFF') }, style]}
    >
      <View style={ROW}>
        {STRIPES.map((i) => (
          <View key={i} style={stripe} />
        ))}
      </View>
    </View>
  );
}
