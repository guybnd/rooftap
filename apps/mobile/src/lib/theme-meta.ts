// Appearance's display data (family names, swatches, mode labels) lives in
// core (THEME_FAMILY_META in theme-preference.ts) so phone and web list the
// same themes. This file keeps the phone's older names for it.
import { THEME_FAMILY_META, THEME_MODE_LABELS, themeFamilyMeta, type ThemeFamilyMeta } from '@homeup/core';

export { themePreferenceLabel } from '@homeup/core';
export type ThemeMeta = ThemeFamilyMeta;
export const themeMeta: readonly ThemeMeta[] = THEME_FAMILY_META;
export const themeModes = [...THEME_MODE_LABELS];
export const themeMetaFor = themeFamilyMeta;
