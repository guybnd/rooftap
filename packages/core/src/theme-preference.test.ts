import { describe, expect, it } from 'vitest';
import {
  THEME_FAMILIES,
  familyHasModes,
  isLightTheme,
  isSketchTheme,
  isPopTheme,
  isStillTheme,
  isThemePreference,
  parseThemePreference,
  preferenceFamily,
  preferenceMode,
  resolveThemePreference,
  themePreference,
} from './theme-preference';
import { themeModeNote } from './theme-preference';
import { THEME_IDS } from './theme-colors';

describe('theme preference', () => {
  it('follows the device by default', () => {
    expect(parseThemePreference(null)).toBe('pop:auto');
    expect(parseThemePreference('obsidian')).toBe('pop:auto');
    expect(resolveThemePreference('ember:auto', 'dark')).toBe('ember-night');
    expect(resolveThemePreference('ember:auto', 'light')).toBe('ember-day');
    expect(resolveThemePreference('ember:auto', null)).toBe('ember-day');
  });

  it('applies the mode to whichever family is picked', () => {
    expect(resolveThemePreference('sorbet:auto', 'dark')).toBe('sorbet-night');
    expect(resolveThemePreference('sorbet:auto', 'light')).toBe('sorbet-day');
    expect(resolveThemePreference('lavender:dark', 'light')).toBe('lavender-night');
    expect(resolveThemePreference('lavender:light', 'dark')).toBe('lavender-day');
    expect(resolveThemePreference('e-ink:dark', 'dark')).toBe('e-ink');
    expect(familyHasModes('e-ink')).toBe(false);
    expect(familyHasModes('ember')).toBe(true);
  });

  it('every theme id belongs to exactly one family', () => {
    for (const id of THEME_IDS) {
      const owners = THEME_FAMILIES.filter((f) => f.variants.light === id || f.variants.dark === id);
      expect(owners, id).toHaveLength(1);
    }
  });

  it('makes Pop the default, with Vapor as its night', () => {
    expect(resolveThemePreference('pop:auto', 'light')).toBe('pop-day');
    expect(resolveThemePreference('pop:auto', 'dark')).toBe('pop-night');
    expect(resolveThemePreference('pop:dark', 'light')).toBe('pop-night');
    expect(parseThemePreference('ember-night')).toBe('ember:dark');
    expect(parseThemePreference('pop-day')).toBe('pop:light');
    expect(parseThemePreference('pop-night')).toBe('pop:dark');
    expect(isLightTheme('pop-day')).toBe(true);
    expect(isLightTheme('pop-night')).toBe(false);
    for (const id of ['pop-day', 'pop-night'] as const) expect(isPopTheme(id)).toBe(true);
    for (const id of THEME_IDS.filter((t) => !t.startsWith('pop-'))) expect(isPopTheme(id), id).toBe(false);
  });

  it('round-trips a family and mode', () => {
    const pref = themePreference('lavender', 'dark');
    expect(pref).toBe('lavender:dark');
    expect(isThemePreference(pref)).toBe(true);
    expect(preferenceFamily(pref)).toBe('lavender');
    expect(preferenceMode(pref)).toBe('dark');
    expect(isThemePreference('lavender:dusk')).toBe(false);
    expect(isThemePreference('ember-day')).toBe(false);
  });

  it('reads values stored before the mode switch', () => {
    expect(parseThemePreference('system')).toBe('pop:auto');
    expect(parseThemePreference('ember-night')).toBe('ember:dark');
    expect(parseThemePreference('sorbet-day')).toBe('sorbet:light');
    expect(parseThemePreference('lavender-night')).toBe('lavender:dark');
    expect(parseThemePreference('e-ink')).toBe('e-ink:auto');
  });

  it('falls back to the default for a stored Axis Mundi preference (retired theme)', () => {
    expect(parseThemePreference('axis-mundi-day')).toBe('pop:auto');
    expect(parseThemePreference('axis-mundi-night')).toBe('pop:auto');
  });

  it('knows which themes are light', () => {
    expect(isLightTheme('ember-day')).toBe(true);
    expect(isLightTheme('ember-night')).toBe(false);
    expect(isLightTheme('e-ink')).toBe(true);
    expect(isLightTheme('sorbet-day')).toBe(true);
    expect(isLightTheme('sorbet-night')).toBe(false);
  });

  it('keeps motion still only under the e-paper theme', () => {
    expect(isStillTheme('e-ink')).toBe(true);
    for (const id of THEME_IDS.filter((t) => t !== 'e-ink')) expect(isStillTheme(id), id).toBe(false);
  });

  it('resolves Marker sketch to its day and night and marks it hand-drawn', () => {
    expect(resolveThemePreference('marker:auto', 'light')).toBe('marker-day');
    expect(resolveThemePreference('marker:auto', 'dark')).toBe('marker-night');
    expect(parseThemePreference('marker-night')).toBe('marker:dark');
    expect(isLightTheme('marker-day')).toBe(true);
    expect(isLightTheme('marker-night')).toBe(false);
    expect(isSketchTheme('marker-day')).toBe(true);
    expect(isSketchTheme('marker-night')).toBe(true);
    for (const id of THEME_IDS.filter((t) => !t.startsWith('marker'))) expect(isSketchTheme(id), id).toBe(false);
  });
});

describe('themeModeNote', () => {
  it('says why a one-look family keeps its look in every mode', () => {
    expect(themeModeNote('graphite')).toBe('Graphite is a night theme, so it stays dark in every mode.');
    expect(themeModeNote('e-ink')).toBe('E-Ink has one look, so it stays light in every mode.');
    expect(themeModeNote('ember')).toBe('Auto follows your device. Light and Dark apply to any theme.');
  });
});
