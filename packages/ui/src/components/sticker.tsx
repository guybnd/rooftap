// The one Pop sticker (Hearth section 10.5): an ink outline, a fill and one
// hard drop. Every hand-drawn sticker on the phone is built from this, so a
// change to how stickers look or move (a new press, a new night colour, a
// new theme) is made here and in core `pop-sticker.ts`, never per screen.
//
// - `stickerStyle(look, night)` is the plain style, for a box that animates
//   itself (a stamp, a peel) or a style hook in the theme.
// - `useStickerStyle(look)` reads day or night from the theme.
// - `<Sticker>` draws one: a View, or a `PopPressable` that sinks onto its
//   drop when it has `onPress` (Hearth 8.2), so no sticker writes a pressed
//   style of its own.
import * as React from 'react';
import { POP_LOOKS } from '@homeup/core';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { PopPressable, type PopPressableProps } from '../primitives/pop-press';
import { useThemeMaterial } from '../theme/theme-provider';
import { stickerStyle, type StickerLook } from '../lib/sticker-style';

export { stickerStyle, type StickerLook };

/** `stickerStyle` with day or night, and hard or soft (the theme kit), read from the theme. */
export function useStickerStyle(look: StickerLook): ViewStyle {
  const material = useThemeMaterial();
  const colours = material.pop ? material.look : POP_LOOKS.day;
  const { fill, drop, line, ink, dropColor, tone, shape } = look;
  const kind = look.kind ?? (material.kit.sticker === 'soft' ? 'soft' : 'hard');
  const dropKey = Array.isArray(drop) ? drop.join('x') : drop;
  const shapeKey = typeof shape === 'object' ? JSON.stringify(shape) : shape;
  return React.useMemo(
    () => stickerStyle({ fill, drop, line, ink, dropColor, tone, shape, kind }, colours),
    // The look's parts, not the object, so a fresh literal does not rebuild it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fill, dropKey, line, ink, dropColor, tone, shapeKey, colours, kind]
  );
}

type LookProps = StickerLook;

export type StickerProps =
  | (LookProps & ViewProps & { onPress?: undefined; style?: StyleProp<ViewStyle> })
  | (LookProps & Omit<PopPressableProps, 'style'> & { onPress: NonNullable<PopPressableProps['onPress']>; style?: StyleProp<ViewStyle> });

/**
 * A Pop sticker. With `onPress` it is a `PopPressable` and sinks onto its
 * drop (immediate with `immediate`, else after the finger rests). Without,
 * a plain View. Layout (size, padding, margins) goes in `style` or
 * `className`; the look goes in the look props.
 */
export const Sticker = React.forwardRef<View, StickerProps>(function Sticker(props, ref) {
  const { fill, drop, line, ink, dropColor, tone, shape, kind, style, ...rest } = props;
  const look = useStickerStyle({ fill, drop, line, ink, dropColor, tone, shape, kind });
  if (rest.onPress) return <PopPressable ref={ref} style={[look, style]} {...(rest as Omit<PopPressableProps, 'style'>)} />;
  return <View ref={ref} style={[look, style]} {...(rest as ViewProps)} />;
});
