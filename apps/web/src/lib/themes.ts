// Appearance's display data (family names, swatches, mode labels) lives in
// core (THEME_FAMILY_META in theme-preference.ts) so web and phone list the
// same themes. This file keeps the web's older names for it.
import { THEME_FAMILY_META, THEME_MODE_LABELS, type ThemeFamilyMeta, type ThemeId, type ThemePreference } from "@homeup/core";

export { themePreferenceLabel } from "@homeup/core";
export type { ThemeId, ThemePreference };
export type ThemeMeta = ThemeFamilyMeta;
export const themes: readonly ThemeMeta[] = THEME_FAMILY_META;
export const themeModes = [...THEME_MODE_LABELS];
