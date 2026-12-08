// The theme kit's raised face (core theme-kit.ts `face`; Graphite: lit from
// above) as a style for any raised box: Card, CardBox, the Now card. One
// object per fill, so a box's style stays the same object between renders.
import type { ViewStyle } from 'react-native';

const faces = new Map<string, ViewStyle>();

export function kitFaceStyle(face: string | null): ViewStyle | null {
  if (!face) return null;
  let style = faces.get(face);
  if (!style) faces.set(face, (style = { experimental_backgroundImage: face }));
  return style;
}
