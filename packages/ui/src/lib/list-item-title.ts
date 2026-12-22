import * as React from 'react';

/**
 * ListItemTitle's children-wrapping rule (HOUP-169 bug fix): a single React
 * element (e.g. a custom `<EditableText>` or a pre-built `<Text>`) renders
 * as-is; a plain string, a number, or a JSX-interpolation array of only
 * primitives like `{emoji} {name}` needs the shared `<Text numberOfLines={1}>`
 * wrapper, or React Native renders loose text nodes it silently drops
 * (the shelf-life screen's 58-blank-row bug). An array of React
 * elements only (e.g. `<Text>` + a trailing `<Pill>`/icon) is a caller-composed
 * layout and must render as-is - wrapping it in `<Text>` would nest a View
 * inside Text and collapse the intended flex-row layout.
 */
export function shouldWrapTitleChildren(children: React.ReactNode): boolean {
  if (Array.isArray(children)) {
    // One bare string beside an element (a name, then a dot) is enough: the
    // phone draws nothing for a string outside a Text, so the row lost its name.
    const text = (c: React.ReactNode) => typeof c === 'string' || typeof c === 'number';
    return children.some(text) || children.every((c) => c == null || typeof c === 'boolean');
  }
  return !React.isValidElement(children);
}
