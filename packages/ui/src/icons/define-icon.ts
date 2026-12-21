// HOUP-988: the one place every phone icon is drawn through. Screens import
// icons from '@homeup/ui/src/icons' (never from lucide or phosphor), so a
// change to how icons draw (a raster cache, a hardware draw path, a default
// stroke) is made here once and every screen inherits it.
import { memo, type ComponentType } from 'react';
import { cssInterop } from 'nativewind';
import { iconPropsEqual } from '@homeup/core';

// HOUP-307: lifts a `className` tone (text-*, opacity-*) into the icon's
// `color` / `opacity` props.
export const ICON_CLASSNAME_MAPPING = {
  className: {
    target: 'style',
    nativeStyleToProp: { color: true, opacity: true },
  },
} as const;

/**
 * Wraps a vendor glyph as an app icon: it skips a redraw when its props did
 * not change (core `iconPropsEqual`; a fresh `style` with the same values
 * counts as unchanged). On Android every re-render resends all props and
 * react-native-svg redraws every shape, so this matters in long lists.
 * The wrapper keeps the glyph's own prop types, and refs pass through.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function defineIcon<C extends ComponentType<any>>(Glyph: C): C {
  const Icon = memo(Glyph, iconPropsEqual);
  // Registered on the wrapper, which is the type screens render, so the
  // className tone reaches it; the glyph inside gets plain props.
  cssInterop(Icon as never, ICON_CLASSNAME_MAPPING);
  return Icon as unknown as C;
}
