// HOUP-68: native port of apps/web/src/components/ui/input.tsx. `file:*`
// (file input styling) doesn't apply on native and is dropped; focus-ring
// classes become a `focus:` NativeWind variant instead of `focus-visible:`
// (RN has no hover/focus-visible distinction).
import * as React from 'react';
import { TextInput, type TextInputProps, type TextStyle } from 'react-native';
import { cn } from '../lib/cn';
import { useSketchControl } from '../theme/sketch';
import { useThemeMaterial } from '../theme/theme-provider';
import { PopOnBlockContext } from '../theme/pop-ink';
import { VAPOR } from '@homeup/core';

// Pop: room inside the pill so text never touches the outline, and a drop
// small enough to stay inside the row's padding.
const POP_FIELD: TextStyle = { paddingHorizontal: 14, minHeight: 40, boxShadow: '3px 4px 0px 0px #161616' };

const INK_TEXT: TextStyle = { color: VAPOR.ink };

export interface InputProps extends TextInputProps {
  className?: string;
  /** React 19 ref-as-prop, handed to the underlying TextInput so screens can
   *  refocus the field imperatively (HOUP-329 keep-focus-after-add). */
  ref?: React.Ref<TextInput>;
}

function Input({ className, ref, style, ...props }: InputProps) {
  // Marker sketch: an outlined field on the quiet surface, no drop.
  const control = useSketchControl(false, false) as TextStyle | undefined;
  const { pop } = useThemeMaterial();
  // A field set bare inside its own row (a search row with its icon, an add
  // row) leaves the outline to that row: `border-0` marks it.
  const bare = /(^|\s)border-0(\s|$)/.test(className ?? '');
  const sketch = bare ? undefined : control && pop ? [control, POP_FIELD] : control;
  // Vapor: on a bright block the field is white, so its text and hint go ink
  // (a TextInput doesn't take the block's ink from Text).
  const onBlock = React.useContext(PopOnBlockContext) && pop;
  const ink = onBlock ? INK_TEXT : undefined;
  return (
    <TextInput
      placeholderTextColor={onBlock ? VAPOR.inkSoft : undefined}
      ref={ref}
      className={cn(
        // NativeWind's `placeholder:` variant maps to the native
        // `placeholderTextColor` prop — no manual color resolution needed.
        'h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-body text-foreground focus:border-ring disabled:opacity-50',
        !onBlock && 'placeholder:text-muted-foreground',
        className
      )}
      style={sketch || ink ? [sketch, ink, style] : style}
      {...props}
    />
  );
}

export { Input };
