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
import { POP_HERO_GLOW, PopHeroGlowContext } from './pop-marker';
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
// Pop type (audit pick type A): meta lines carry the second fact on a row,
// so caption text is 13px, never the faintest 12px. Labels keep their step.
const POP_META: TextStyle = { fontSize: 13, lineHeight: 18 };
const isCaption = (className: string | undefined) => !!className && /(^|\s)text-(caption|xs)(\s|$)/.test(className) && !/(^|\s)uppercase(\s|$)/.test(className);

// Pop links (audit pick links A): a coral text link reads as a stray accent on
// the colour blocks, so under Pop it is ink (or night white) and underlined.
const PRIMARY = /(^|\s)text-primary(?=\s|$)/;
const popLink = (className: string) => className.replace(PRIMARY, '$1text-foreground underline');

function Text({ className: rawClass, style, ...props }: TextProps) {
  const { pop } = useThemeMaterial();
  const className = pop && rawClass && PRIMARY.test(rawClass) ? popLink(rawClass) : rawClass;
  const popFace = pop ? (isDisplay(className) ? POP_DISPLAY : isMono(className) ? POP_DATA : null) : null;
  const popMeta = pop && isCaption(className) ? POP_META : null;
  // Vapor: on a bright block every text is ink (an explicit style colour still wins).
  const blockInk = usePopBlockInk(className);
  // Night hero (audit pick B): a hero number in a PopHeroMark glows.
  const glow = React.useContext(PopHeroGlowContext) && /(^|\s)text-hero/.test(className ?? '') ? POP_HERO_GLOW : null;
  return <RNText className={cn('font-sans', className)} style={popFace || popMeta || blockInk || glow ? [popFace, popMeta, blockInk, style, glow] : style} {...props} />;
}

export { Text };
export type { TextProps };
