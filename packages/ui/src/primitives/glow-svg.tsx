// An Svg for soft gradients: every RadialGradient on the phone draws inside one.
//
// react-native-svg on Android sizes a radial gradient from the shape it fills
// (or from its own numbers). When that comes out at 0, the platform's
// RadialGradient throws "ending radius must be > 0" while drawing, and the
// whole app crashes on launch (Dec 21: the demo household, on main). A glow
// sized in percent of a box that has not been laid out yet, or of a page that
// is 0 high for a frame, is enough.
//
// So a GlowSvg draws its children only while it has a size above 0. Given
// sizes in numbers, it decides at once (no extra render). Given percent
// sizes, it waits for its own layout: the first frame shows no glow, which
// nobody sees under a soft wash. A guard test (glow-svg.test.ts) fails any
// file that imports RadialGradient without drawing it in a GlowSvg.
import * as React from 'react';
import type { LayoutChangeEvent } from 'react-native';
import Svg, { type SvgProps } from 'react-native-svg';

/** True when a size is a number above 0; null when it is a percent or missing (only a layout can tell). */
export function glowSizeKnown(size: SvgProps['width']): boolean | null {
  if (typeof size === 'number') return size > 0;
  if (typeof size === 'string' && /^\d+(\.\d+)?$/.test(size)) return Number(size) > 0;
  return null;
}

export function GlowSvg({ children, onLayout, ...props }: SvgProps) {
  const w = glowSizeKnown(props.width);
  const h = glowSizeKnown(props.height);
  const fixed = w !== null && h !== null;
  const [laidOut, setLaidOut] = React.useState(false);
  const layout = React.useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setLaidOut(width > 0 && height > 0);
      onLayout?.(e);
    },
    [onLayout]
  );
  const draw = fixed ? !!w && !!h : w !== false && h !== false && laidOut;
  return (
    <Svg {...props} onLayout={fixed ? onLayout : layout}>
      {draw ? children : null}
    </Svg>
  );
}
