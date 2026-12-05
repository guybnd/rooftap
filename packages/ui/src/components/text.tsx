// HOUP-298: native has no font cascade (unlike web's `font-sans` on the root
// element, apps/web/src/app/layout.tsx) and no other @homeup/ui primitive
// defaults a family, so a bare RN `<Text>` renders the OS default (Roboto),
// not any Hearth face. This wraps RN `Text` and merges in the body face by
// default — callers that set an explicit family class (`font-heading`,
// `font-mono`, or a `text-<step>` size class, which also carries a family
// per the tailwind-preset step->face mapping) still win via `cn`'s
// tailwind-merge. Color is intentionally left alone (inherited/explicit),
// to avoid changing anything beyond the font-family leak this fixes.
import * as React from 'react';
import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';
import { usePopBlockInk } from '../theme/pop-ink';

// Pop (Hearth section 10.5): page titles on the Display step letter in
// Archivo Black, like its headings. Other themes keep the preset's face.
const POP_DISPLAY = { fontFamily: 'ArchivoBlack_400Regular' } as const;
const isDisplay = (className: string | undefined) => !!className && /(^|\s)text-display(\s|$)/.test(className);
// Pop: times and counts drop the typewriter face (Guy: "1:09pm" read as code);
// tabular figures keep the digits lined up.
const POP_DATA: TextStyle = { fontFamily: 'Geist_600SemiBold', fontVariant: ['tabular-nums'] };
const isMono = (className: string | undefined) => !!className && /(^|\s)font-mono(\s|$)/.test(className);

function Text({ className, style, ...props }: TextProps) {
  const { pop } = useThemeMaterial();
  const popFace = pop ? (isDisplay(className) ? POP_DISPLAY : isMono(className) ? POP_DATA : null) : null;
  // Vapor: on a bright block every text is ink (an explicit style colour still wins).
  const blockInk = usePopBlockInk(className);
  return <RNText className={cn('font-sans', className)} style={popFace || blockInk ? [popFace, blockInk, style] : style} {...props} />;
}

export { Text };
export type { TextProps };
