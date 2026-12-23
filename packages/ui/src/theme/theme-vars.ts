// HOUP-68: turns one @homeup/core THEME_TOKENS entry into the CSS custom
// property record the Tailwind preset's `var(--color-x)` / `var(--radius-x)`
// references resolve against (see ../../tailwind-preset.js). This is the
// runtime half of the token bridge — the preset only ever declares names.
import { deriveRadiusScale, isHueSetId, themeKit, type ThemeKit, POP_LOOKS, type PopLook, isPopTheme, isSketchTheme, isStillTheme, themeHasGraffiti, THEME_TOKENS, type BodyTextureKind, type HueScheme, type ThemeId } from '@homeup/core';
import { isLightOklch, resolveBoxShadowOklch, resolveOklchToRgba, resolveOklchToRgbTriplet, hexTriplet } from './resolve-color';

export type ThemeVars = Record<
  | `--color-${string}`
  | `--radius-${'sm' | 'md' | 'lg' | 'xl'}`
  | '--card-shadow'
  | '--glass-bg'
  | '--glass-border'
  | '--glass-highlight'
  | '--glass-shadow'
  | '--texture-opacity'
  | '--font-inscription'
  | '--font-heading'
  | '--font-hero'
  | '--font-mono',
  string
>;

const cache = new Map<ThemeId, ThemeVars>();

/** Resolved once per theme id and cached — 30-ish oklch->hex conversions, not a per-render cost. */
export function themeVars(themeId: ThemeId): ThemeVars {
  const cached = cache.get(themeId);
  if (cached) return cached;

  const tokens = THEME_TOKENS[themeId];
  const radius = deriveRadiusScale(tokens.radius);

  const vars: Record<string, string> = {};
  for (const [key, oklch] of Object.entries(tokens.colors)) {
    vars[`--color-${key}`] = resolveOklchToRgbTriplet(oklch);
  }
  // `text-primary`: the primary itself, or a light look's darker letters.
  const link = themeKit(themeId).look?.link;
  vars['--color-primary-text'] = link ? hexTriplet(link) : vars['--color-primary'];
  vars['--radius-sm'] = `${radius.sm}px`;
  vars['--radius-md'] = `${radius.md}px`;
  vars['--radius-lg'] = `${radius.lg}px`;
  vars['--radius-xl'] = `${radius.xl}px`;

  // HOUP-132: material tokens, alpha preserved (see resolve-color.ts) —
  // consumed via useThemeMaterial()/themeMaterial(), not through Tailwind's
  // <alpha-value> modifier.
  vars['--card-shadow'] = resolveBoxShadowOklch(tokens.material.cardShadow);
  vars['--glass-bg'] = resolveOklchToRgba(tokens.material.glass.bg);
  vars['--glass-border'] = resolveOklchToRgba(tokens.material.glass.border);
  vars['--glass-highlight'] = resolveOklchToRgba(tokens.material.glass.highlight);
  vars['--glass-shadow'] = resolveOklchToRgba(tokens.material.glass.shadow);
  vars['--texture-opacity'] = String(tokens.material.texture.opacity);
  // `.cap-inscription` group labels: the body face on every theme since the
  // Axis Mundi pair (whose Cinzel capitals this var carried) was retired.
  vars['--font-inscription'] = 'Geist_500Medium';
  // The Hero type step's face: Sorbet's round Fredoka, Lavender's Fraunces,
  // Bricolage elsewhere (mirrors web's `[data-theme^=...] .text-hero` rules).
  // The theme kit's `type`: 'sans' (Graphite) letters headings, the big
  // number and times in Geist 600 (core theme-kit.ts).
  const sans = themeKit(themeId).type === 'sans';
  vars['--font-hero'] = sans
    ? 'Geist_600SemiBold'
    : themeId.startsWith('sorbet')
    ? 'Fredoka_700Bold'
    : themeId.startsWith('lavender')
      ? 'Fraunces_700Bold'
      : isSketchTheme(themeId)
        ? 'ShantellSans_800ExtraBold'
        : isPopTheme(themeId)
          ? 'ArchivoBlack_400Regular'
          : 'BricolageGrotesque_800ExtraBold';
  // The `font-heading` face: Marker sketch letters headings in Shantell Sans
  // (Hearth section 10.4), every other theme in Bricolage.
  // Pop letters them in Archivo Black (Hearth section 10.5).
  vars['--font-heading'] = sans ? 'Geist_600SemiBold' : isSketchTheme(themeId) ? 'ShantellSans_700Bold' : isPopTheme(themeId) ? 'ArchivoBlack_400Regular' : 'BricolageGrotesque_600SemiBold';

  // `font-mono` (times, codes): Geist Mono, or Geist under a 'sans' kit.
  vars['--font-mono'] = sans ? 'Geist_600SemiBold' : 'GeistMono_600SemiBold';

  const result = vars as ThemeVars;
  cache.set(themeId, result);
  return result;
}

/** Fully-resolved, RN-ready material values for the given theme — the shape `useThemeMaterial()` exposes via context. */
export interface ResolvedThemeMaterial {
  /** The theme's `rounded-xl` in px (`--radius-xl`): a framed group slice's corners. */
  radiusXl: number;
  /** Alpha-preserving, comma-`rgba(...)` box-shadow string; `"none"` passes through unchanged. */
  cardShadow: string;
  glassBg: string;
  glassBorder: string;
  glassHighlight: string;
  glassShadow: string;
  textureKind: BodyTextureKind;
  textureOpacity: number;
  /** `rgb(r, g, b)` — the theme's `--color-border`, the same hairline color web's body-texture patterns draw with. */
  textureColor: string;
  /**
   * HOUP-199: expo-status-bar `style` value for this theme — 'dark' icons on
   * this theme's light `background`, 'light' icons on its
   * dark one. Derived from the same `background` token
   * `ScreenBackground`'s `bg-background` paints with, so it never drifts from
   * what's actually on screen.
   */
  statusBarStyle: 'light' | 'dark';
  /**
   * `rgb(r, g, b)` form of the theme's `--color-background`, for surfaces
   * that can't take a NativeWind class: the theme root, React Navigation's
   * theme, and the Android window behind everything (expo-system-ui).
   */
  background: string;
  /**
   * Which swatch of a section hue (section-hues.ts) this theme wears: light
   * ground = 'light', dark = 'dark', the e-paper theme = 'ink' (one grey),
   * or the theme's own hue set (Sorbet). hueSchemeTone() gives its ground.
   */
  scheme: HueScheme;
  /**
   * Hearth v2: the section glow. Every theme wears it except the flat
   * e-paper theme.
   */
  sectionGlow: boolean;
  /**
   * Marker sketch (core isSketchTheme, Hearth section 10.4): shared boxes
   * draw ink outlines and hard offset drops (theme/sketch.tsx), and the
   * Hero number gets a highlighter stroke.
   */
  sketch: boolean;
  /**
   * Pop (core isPopTheme, Hearth section 10.5): comic stickers. Pop also
   * sets `sketch`, so shared boxes take the outlined path, and each sketch
   * helper (theme/sketch.tsx) then draws Pop's version: comic corners,
   * per-page colours, sticker buttons, blob tiles and marker strokes.
   */
  pop: boolean;
  /** Pop graffiti (HOUP-889): the theme draws the page's doodles on its ground (core themeHasGraffiti). */
  graffiti: boolean;
  /** `rgb(r, g, b)` ink for sketch outlines and drops: the theme's border. */
  ink: string;
  /** Quiet control surface under sketch: the card by day, muted by night. */
  sketchSurface: string;
  /** `rgb(r, g, b)` of the theme's `--color-primary`: a sketch main button's fill, painted on its face layer. */
  sketchPrimary: string;
  /** The Hero number's highlighter under sketch. */
  sketchHighlight: string;
  /**
   * The e-paper theme (core isStillTheme): every animation is instant and
   * the tab glide is off, as under the device's reduced-motion setting.
   * Read it through useStillMotion(), which ORs the two.
   */
  still: boolean;
  /** Which variant of each shared part this theme wears (core theme-kit.ts). */
  kit: ThemeKit;
  /**
   * Every colour the hard-sticker parts paint, by role (core pop-look.ts): the
   * kit's look. Themes with none get the look of their own brightness, for the
   * few shared parts that borrow a colour.
   */
  look: PopLook;
}

function textureColorOf(triplet: string): string {
  return `rgb(${triplet.split(' ').join(', ')})`;
}

/** Resolved once per theme id, reusing themeVars' cache — not a per-render cost. */
export function themeMaterial(themeId: ThemeId): ResolvedThemeMaterial {
  const vars = themeVars(themeId);
  const { texture } = THEME_TOKENS[themeId].material;
  return {
    radiusXl: parseFloat(vars['--radius-xl']),
    cardShadow: vars['--card-shadow'],
    glassBg: vars['--glass-bg'],
    glassBorder: vars['--glass-border'],
    glassHighlight: vars['--glass-highlight'],
    glassShadow: vars['--glass-shadow'],
    textureKind: texture.kind,
    textureOpacity: texture.opacity,
    textureColor: `rgb(${vars['--color-border'].split(' ').join(', ')})`,
    statusBarStyle: isLightOklch(THEME_TOKENS[themeId].colors.background) ? 'dark' : 'light',
    background: `rgb(${vars['--color-background'].split(' ').join(', ')})`,
    scheme: isStillTheme(themeId) ? 'ink' : isHueSetId(themeId) ? themeId : isLightOklch(THEME_TOKENS[themeId].colors.background) ? 'light' : 'dark',
    sectionGlow: themeKit(themeId).glow === 'page',
    kit: themeKit(themeId),
    look: themeKit(themeId).look ?? (isLightOklch(THEME_TOKENS[themeId].colors.background) ? POP_LOOKS.day : POP_LOOKS.night),
    still: isStillTheme(themeId),
    sketch: isSketchTheme(themeId) || isPopTheme(themeId),
    pop: isPopTheme(themeId),
    graffiti: themeHasGraffiti(themeId),
    ink: textureColorOf(vars['--color-border']),
    sketchSurface: textureColorOf(isLightOklch(THEME_TOKENS[themeId].colors.background) ? vars['--color-card'] : vars['--color-muted']),
    sketchPrimary: textureColorOf(vars['--color-primary']),
    sketchHighlight: isLightOklch(THEME_TOKENS[themeId].colors.background) ? '#FFD24A' : '#FF6A4A',
  };
}
