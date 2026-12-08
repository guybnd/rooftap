// Hearth v2: what a person picks in Appearance settings is a *preference*,
// not a theme id: a theme family (Ember, Sorbet, Lavender, E-Ink, Marker
// sketch) plus a
// mode, Light, Dark or Auto. Auto follows the device's light/dark setting.
// The mode applies to whichever family is picked; a family with one variant
// (E-Ink) wears it in every mode. Both apps resolve through here so web and
// native can never disagree on which theme a preference paints with.
import { THEME_IDS, THEME_TOKENS, type ThemeId } from './theme-colors';

export type ColorScheme = 'light' | 'dark';

export type ThemeFamilyId = 'pop' | 'ember' | 'sorbet' | 'lavender' | 'e-ink' | 'marker' | 'graphite';

export type ThemeMode = 'auto' | 'light' | 'dark';

/** Stored as one string, `family:mode`, e.g. `ember:auto`. */
export type ThemePreference = `${ThemeFamilyId}:${ThemeMode}`;

export interface ThemeFamily {
  id: ThemeFamilyId;
  /** The variant for each scheme. A single-variant family names it twice. */
  variants: Record<ColorScheme, ThemeId>;
}

export const THEME_FAMILIES: readonly ThemeFamily[] = [
  // Pop (Dec 2026) is the default: comic stickers by day, Vapor at night (Hearth section 10.5).
  { id: 'pop', variants: { light: 'pop-day', dark: 'pop-night' } },
  { id: 'ember', variants: { light: 'ember-day', dark: 'ember-night' } },
  { id: 'sorbet', variants: { light: 'sorbet-day', dark: 'sorbet-night' } },
  { id: 'lavender', variants: { light: 'lavender-day', dark: 'lavender-night' } },
  { id: 'e-ink', variants: { light: 'e-ink', dark: 'e-ink' } },
  { id: 'marker', variants: { light: 'marker-day', dark: 'marker-night' } },
  // Graphite (Dec 2026, internally "Adult mode"): night only, so it wears the
  // same dark variant in every mode.
  { id: 'graphite', variants: { light: 'graphite', dark: 'graphite' } },
];

export const THEME_MODES: readonly ThemeMode[] = ['auto', 'light', 'dark'];

export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'pop:auto';

/** The theme the default preference resolves to for each device color scheme. */
export const SYSTEM_THEME_IDS: Record<ColorScheme, ThemeId> = {
  light: 'pop-day',
  dark: 'pop-night',
};

/**
 * Storage key for the preference on both platforms. Deliberately not the
 * pre-v2 `homeup-theme` key: that one only ever held an Axis Mundi id, and
 * starting fresh moved everyone onto the redesign's default.
 */
export const THEME_PREFERENCE_STORAGE_KEY = 'homeup-theme-pref';

/** Themes whose ground is light (dark status-bar icons, no `.dark` class on web). */
export const LIGHT_THEME_IDS: readonly ThemeId[] = ['ember-day', 'e-ink', 'sorbet-day', 'lavender-day', 'marker-day', 'pop-day'];

/**
 * Themes for e-paper screens: flat (no glow, shadow or blur), greyscale
 * section tiles, and still (every transition is instant, no tab glide).
 * Both apps gate on isStillTheme rather than naming the id.
 */
export const STILL_THEME_IDS: readonly ThemeId[] = ['e-ink'];

/**
 * Hand-drawn themes (Marker sketch): ink outlines, hard offset drops in the
 * section hue instead of soft shadows, Shantell Sans headings and hero
 * number, and no section glow. Both apps gate on isSketchTheme rather than
 * naming the id (Hearth section 10.4).
 */
export const SKETCH_THEME_IDS: readonly ThemeId[] = ['marker-day', 'marker-night'];

/**
 * Comic-sticker themes (Pop): ink outlines, hard offset shadows, sticker
 * buttons, blob tiles, page colours with an opposite accent, marker strokes
 * and Archivo Black lettering (Hearth section 10.5). Both apps gate on
 * isPopTheme rather than naming the id.
 */
export const POP_THEME_IDS: readonly ThemeId[] = ['pop-day', 'pop-night'];

/**
 * Matte black themes (Graphite, internally "Adult mode"): raised graphite
 * cards lit from above, soft drops, a coral accent and section hues that
 * glow in at the card edge. Night only. Both apps gate on isGraphiteTheme
 * rather than naming the id; the look's values live in themes/graphite.ts.
 */
export const GRAPHITE_THEME_IDS: readonly ThemeId[] = ['graphite'];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function themeFamily(id: ThemeFamilyId): ThemeFamily {
  return THEME_FAMILIES.find((f) => f.id === id) ?? THEME_FAMILIES[0];
}

/** The family a theme id belongs to. */
export function familyOfTheme(themeId: ThemeId): ThemeFamily {
  return THEME_FAMILIES.find((f) => f.variants.light === themeId || f.variants.dark === themeId) ?? THEME_FAMILIES[0];
}

/** True when the family's light and dark variants differ, so the mode switch means something. */
export function familyHasModes(id: ThemeFamilyId): boolean {
  const { variants } = themeFamily(id);
  return variants.light !== variants.dark;
}

/** The note under Auto, Light and Dark in Appearance for a family. */
export function themeModeNote(id: ThemeFamilyId): string {
  if (familyHasModes(id)) return 'Auto follows your device. Light and Dark apply to any theme.';
  const { name } = themeFamilyMeta(id) ?? { name: id };
  // The one look's ground: oklch lightness under one half is a night look.
  const ground = THEME_TOKENS[themeFamily(id).variants.light].colors.background;
  return parseFloat(ground.slice(ground.indexOf('(') + 1)) < 0.5
    ? `${name} is a night theme, so it stays dark in every mode.`
    : `${name} has one look, so it stays light in every mode.`;
}

export function themePreference(family: ThemeFamilyId, mode: ThemeMode): ThemePreference {
  return `${family}:${mode}`;
}

export function preferenceFamily(preference: ThemePreference): ThemeFamilyId {
  return preference.slice(0, preference.indexOf(':')) as ThemeFamilyId;
}

export function preferenceMode(preference: ThemePreference): ThemeMode {
  return preference.slice(preference.indexOf(':') + 1) as ThemeMode;
}

export function isThemePreference(value: unknown): value is ThemePreference {
  if (typeof value !== 'string') return false;
  const [family, mode, extra] = value.split(':');
  return (
    extra === undefined &&
    THEME_FAMILIES.some((f) => f.id === family) &&
    (THEME_MODES as readonly string[]).includes(mode)
  );
}

/**
 * Reads a stored value. Values from before the mode switch still parse:
 * `system` was Ember on Auto, and a pinned theme id keeps its family with
 * the mode its ground had. Anything missing, stale (a retired theme) or
 * garbage falls back to the default.
 */
export function parseThemePreference(value: unknown): ThemePreference {
  if (isThemePreference(value)) return value;
  if (value === 'system') return DEFAULT_THEME_PREFERENCE;
  if (isThemeId(value)) {
    const family = familyOfTheme(value);
    if (!familyHasModes(family.id)) return themePreference(family.id, 'auto');
    return themePreference(family.id, family.variants.light === value ? 'light' : 'dark');
  }
  return DEFAULT_THEME_PREFERENCE;
}

/** The concrete theme a preference paints with, given the device's current scheme (null/unknown = light). */
export function resolveThemePreference(preference: ThemePreference, scheme: ColorScheme | null | undefined): ThemeId {
  const mode = preferenceMode(preference);
  const resolved: ColorScheme = mode === 'auto' ? (scheme === 'dark' ? 'dark' : 'light') : mode;
  return themeFamily(preferenceFamily(preference)).variants[resolved];
}

export function isLightTheme(themeId: ThemeId): boolean {
  return LIGHT_THEME_IDS.includes(themeId);
}

export function isStillTheme(themeId: ThemeId): boolean {
  return STILL_THEME_IDS.includes(themeId);
}

export function isSketchTheme(themeId: ThemeId): boolean {
  return SKETCH_THEME_IDS.includes(themeId);
}

export function isPopTheme(themeId: ThemeId): boolean {
  return POP_THEME_IDS.includes(themeId);
}

export function isGraphiteTheme(themeId: ThemeId): boolean {
  return GRAPHITE_THEME_IDS.includes(themeId);
}

/**
 * What Appearance settings shows for each family, in list order. Both apps
 * read this list, so a new theme is added once.
 */
export interface ThemeFamilyMeta {
  id: ThemeFamilyId;
  name: string;
  description: string;
  /** Swatch fill(s); two values draw a split swatch (light | dark). */
  accent: string | [string, string];
}

export const THEME_FAMILY_META: readonly ThemeFamilyMeta[] = [
  { id: 'pop', name: 'Pop', description: 'Comic stickers in bold colour by day, neon Vapor at night', accent: ['#FF5A6E', '#FF7A5C'] },
  { id: 'ember', name: 'Ember', description: 'Warm paper and ink, one coral accent', accent: ['#C8462A', '#FF7A5C'] },
  { id: 'sorbet', name: 'Sorbet', description: 'Gummy pastels and a mango accent', accent: ['#F28A2E', '#FFA33E'] },
  { id: 'lavender', name: 'Lavender', description: 'Lilac mist and plum dusk, a violet accent', accent: ['#7B57C8', '#CAACFF'] },
  { id: 'graphite', name: 'Graphite', description: 'Preview, still being built: matte black cards lit from above, for the night', accent: ['#26262B', '#FF7A59'] },
  { id: 'marker', name: 'Marker sketch', description: 'Drawn in ink on paper, coloured in with markers', accent: ['#FFD24A', '#3D2146'] },
  { id: 'e-ink', name: 'E-Ink', description: 'Flat greys and no motion, for e-paper screens', accent: '#1A1A1A' },
];

export const THEME_MODE_LABELS: readonly { value: ThemeMode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function themeFamilyMeta(id: ThemeFamilyId): ThemeFamilyMeta | undefined {
  return THEME_FAMILY_META.find((t) => t.id === id);
}

/** "Sorbet, Auto": the Appearance row's current value. A one-variant family shows its name only. */
export function themePreferenceLabel(preference: ThemePreference): string {
  const family = preferenceFamily(preference);
  const name = themeFamilyMeta(family)?.name ?? family;
  if (!familyHasModes(family)) return name;
  const mode = THEME_MODE_LABELS.find((m) => m.value === preferenceMode(preference))?.label;
  return mode ? `${name}, ${mode}` : name;
}
