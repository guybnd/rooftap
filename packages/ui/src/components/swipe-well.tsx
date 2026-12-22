// Graphite's swipe, "lit well" (round 3 pick swipe A, mock moves.js wireSwipe
// and moves.css `.u-A`): what a swiped row slides over. A dark well sunk into
// the card; the pulled side's icon grows with the pull and, past the line,
// takes the side's colour with a glow and a hop while its label fades in. A
// soft light of the colour follows the finger. SwipeActions draws it under a
// row when the theme kit's `swipe` is 'well', and owns the drag itself.
import * as React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { GRAPHITE_SWIPE, hexAlpha, swipeLeakCss } from '@homeup/core';
import { Text } from './text';
import { useTouchLayer } from '../primitives/touch-layer';

const W = GRAPHITE_SWIPE;

export interface SwipeWellSide {
  /** The icon in the side's colour (the mock's 22 px glyph). */
  icon: (color: string) => React.ReactNode;
  label?: string;
}

export interface SwipeWellProps {
  /** The row's pull in px: right is positive. Read on the UI thread. */
  offset: SharedValue<number>;
  /** 1 once the pull is past the line (GRAPHITE_SWIPE.threshold). */
  armed: SharedValue<number>;
  /** The armed icon's hop, from `icon.from` to 1 on GRAPHITE_ALIVE.hop. Rests at 1. */
  hop: SharedValue<number>;
  /** The label's fade, 0 to 1 over `label.fadeMs`. */
  labelOn: SharedValue<number>;
  /** A redraw counter (useRedrawOnScreen): every style here reads it, so a redraw never leaves an old answer on screen. */
  drawn: SharedValue<number>;
  /** Which side is pulled: 1 right (the left side shows), -1 left. */
  side: 1 | -1;
  /** Past the line, on the JS side: the colour and the glow. */
  active: boolean;
  /** What the pulled side does. */
  what: SwipeWellSide;
  /** The well fills its row's place in a card edge to edge, so the card's own corners cut it: no corners of its own. */
  square?: boolean;
}

export function SwipeWell({ offset, armed, hop, labelOn, drawn, side, active, what, square }: SwipeWellProps) {
  useTouchLayer('swipe-well');
  const color = active ? (side > 0 ? W.colors.right : W.colors.left) : W.icon.dim;
  const accent = side > 0 ? W.colors.right : W.colors.left;
  // The mock's `--p`: how far along to the line the pull is, 0 to 1.
  const wellStyle = useAnimatedStyle(() => ({ opacity: (drawn.value, offset.value !== 0 ? 1 : 0) }));
  const growStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.abs(offset.value) / W.threshold);
    return { transform: [{ scale: (drawn.value, W.icon.from + (1 - W.icon.from) * p) }] };
  });
  const leakStyle = useAnimatedStyle(() => ({ opacity: (drawn.value, Math.min(1, Math.abs(offset.value) / W.threshold)) }));
  // The hop plays only once armed; under the line the glyph rests at full size.
  const hopStyle = useAnimatedStyle(() => ({ transform: [{ scale: (drawn.value, armed.value ? hop.value : 1) }] }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: (drawn.value, labelOn.value) }));

  const glow = active ? { filter: `drop-shadow(0 0 ${W.icon.glowBlur}px ${hexAlpha(accent, W.icon.glowAlpha)})` } : null;
  const icon = (
    <Animated.View style={[hopStyle, glow]}>{what.icon(color)}</Animated.View>
  );
  const label = what.label ? (
    <Animated.View style={labelStyle}>
      <Text numberOfLines={1} style={{ fontSize: W.label.px, fontWeight: W.label.weight, color }}>
        {what.label}
      </Text>
    </Animated.View>
  ) : null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.well, square ? SQUARE : null, { justifyContent: side > 0 ? 'flex-start' : 'flex-end' }, wellStyle]}
      accessible={!!what.label}
      accessibilityLabel={what.label}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.leak, side > 0 ? { left: -W.leak.outPx } : { right: -W.leak.outPx }, { experimental_backgroundImage: swipeLeakCss(accent) }, leakStyle]}
      />
      <Animated.View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[styles.side, { transformOrigin: side > 0 ? 'left center' : 'right center' }, growStyle]}
      >
        {side > 0 ? icon : label}
        {side > 0 ? label : icon}
      </Animated.View>
    </Animated.View>
  );
}

/** A row's own icon at the well's size and colour. */
export function wellIcon(node: React.ReactNode, color: string): React.ReactNode {
  if (!React.isValidElement(node)) return node;
  return React.cloneElement(node as React.ReactElement<{ size?: number; color?: string; className?: string }>, {
    size: W.icon.px,
    color,
    className: undefined,
  });
}

const SQUARE = { borderRadius: 0 } as const;

const styles = StyleSheet.create({
  well: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: W.well.padX,
    borderRadius: W.well.radius,
    overflow: 'hidden',
    backgroundColor: W.well.fill,
    boxShadow: W.well.shadow,
  },
  leak: {
    position: 'absolute',
    top: `-${W.leak.overPct}%`,
    bottom: `-${W.leak.overPct}%`,
    width: W.leak.widthPx,
  },
  side: { flexDirection: 'row', alignItems: 'center', gap: W.well.gap },
});
