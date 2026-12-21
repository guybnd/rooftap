// The Text primitive's reading of a class list (components/text.tsx): the
// merged class (the body face first, so a caller's family or step wins
// through `cn`) and the Pop checks it makes on it. A row draws many Texts on
// every frame it changes, so each distinct class list is read once and kept.
// Plain data in and out, so it is tested without a renderer.
import { cn } from './cn';
import { cacheByKey } from './key-cache';

export interface TextClassInfo {
  /** `cn('font-sans', className)`. */
  merged: string;
  /** Has `text-display`: Pop letters it in Archivo Black. */
  display: boolean;
  /** Has `font-mono`: Pop sets it in Geist with tabular figures. */
  mono: boolean;
  /** Has `text-caption` or `text-xs`, and is not `uppercase`: Pop's 13px meta line. */
  caption: boolean;
  /** Has a `text-hero` class: a hero number, which glows inside a PopHeroMark at night. */
  hero: boolean;
}

const PRIMARY = /(^|\s)text-primary(?=\s|$)/;

const readTextClass = cacheByKey(
  (className: string): TextClassInfo => ({
    merged: cn('font-sans', className),
    display: /(^|\s)text-display(\s|$)/.test(className),
    mono: /(^|\s)font-mono(\s|$)/.test(className),
    caption: /(^|\s)text-(caption|xs)(\s|$)/.test(className) && !/(^|\s)uppercase(\s|$)/.test(className),
    hero: /(^|\s)text-hero/.test(className),
  }),
  1000
);

const NONE: TextClassInfo = { merged: cn('font-sans'), display: false, mono: false, caption: false, hero: false };

/** What Text reads from a class list, worked out once per distinct list. */
export function textClassInfo(className: string | undefined): TextClassInfo {
  return className ? readTextClass(className) : NONE;
}

/** Pop links: `text-primary` becomes ink and underlined. Kept per class list. */
export const popLinkClass = cacheByKey((className: string): string => className.replace(PRIMARY, '$1text-foreground underline'), 500);

/** True when a class list has `text-primary` (a link colour Pop turns to ink). */
export const hasPrimaryText = cacheByKey((className: string): boolean => PRIMARY.test(className), 500);
