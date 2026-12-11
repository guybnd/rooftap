// HOUP-84: native counterpart of apps/web's src/components/theme-provider.tsx
// — adds the missing stateful/persisted layer on top of @homeup/ui's
// ThemeProvider (HOUP-68), which only accepts a static `themeId` prop and
// exposes no context/hook (see that file's own header comment). This does
// NOT rebuild ThemeProvider — it wraps it, loading/saving the chosen
// ThemePreference via expo-secure-store (mirroring web's localStorage) and exposing
// a useAppTheme() hook so the Appearance settings panel can switch themes.
import * as React from 'react';
import { useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SystemUI } from '@/lib/platform/system-ui';
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider, type Theme } from 'expo-router';
import { ThemeProvider, useThemeMaterial } from '@homeup/ui';
import {
  DEFAULT_THEME_PREFERENCE,
  parseThemePreference,
  resolveThemePreference,
  type ThemeId,
  type ThemePreference,
} from '@homeup/core';
import { readLocalPref, writeLocalPref, migrateFromSecureStore, dropSecureStoreCopy } from '@/lib/local-prefs';

// Hearth v2: what Appearance settings stores is a preference: a theme family
// plus Light, Dark or Auto (Auto follows the phone's light/dark setting via
// useColorScheme). `themeId` is what that resolves to right now.
interface AppThemeContextValue {
  preference: ThemePreference;
  themeId: ThemeId;
  setPreference: (preference: ThemePreference) => void;
}

const AppThemeContext = React.createContext<AppThemeContextValue>({
  preference: DEFAULT_THEME_PREFERENCE,
  themeId: resolveThemePreference(DEFAULT_THEME_PREFERENCE, 'light'),
  setPreference: () => {},
});

export function useAppTheme(): AppThemeContextValue {
  return React.useContext(AppThemeContext);
}

// HOUP-199: edge-to-edge is on by default (no `androidStatusBar` config) —
// `ScreenBackground` already paints full-bleed under the transparent status
// bar, so only icon contrast needs driving per theme. Mounted inside
// ThemeProvider (below) so useThemeMaterial() resolves the live theme's
// derived `statusBarStyle`, and re-renders it on every theme switch.
function StatusBarSync() {
  const material = useThemeMaterial();
  return <StatusBar style={material.statusBarStyle} />;
}

// White-flash fix: React Navigation paints every navigator container and
// screen with its own theme, which defaults to a near-white light theme, and
// Android paints the window behind the app white unless told otherwise.
// Either one showed through for a moment whenever a screen mounted before
// drawing, e.g. the first frames after the splash. Both now take the Rooftap
// theme's background.
function NavigationThemeSync({ children }: { children: React.ReactNode }) {
  const material = useThemeMaterial();
  React.useEffect(() => {
    SystemUI.setBackgroundColorAsync(material.background).catch(() => {});
  }, [material.background]);
  const theme = React.useMemo<Theme>(() => {
    const base = material.statusBarStyle === 'light' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, background: material.background, card: material.background },
    };
  }, [material.background, material.statusBarStyle]);
  return <NavigationThemeProvider value={theme}>{children}</NavigationThemeProvider>;
}

// Cold-start fix: the preference is a local pref (core local-prefs.ts) in the
// synchronous SQLite kv-store, read in the useState initializer, so the first
// frame is already the right theme (an async-only SecureStore read flashed the
// default theme on every launch). An install that only kept it in SecureStore
// moves it over once. useColorScheme() is synchronous too, so Auto also paints
// correctly on the first frame.
// Profiling builds only: EXPO_PUBLIC_PERF_THEME (a preference like
// `ember:light`) pins the theme, so one build can be timed under two themes.
const PERF_THEME = process.env.EXPO_PUBLIC_PERF_THEME;

function readMirroredPreference(): ThemePreference | null {
  if (PERF_THEME) return parseThemePreference(PERF_THEME);
  try {
    // A value from before the Light/Dark/Auto switch parses too (core parseThemePreference).
    const stored = readLocalPref('theme.preference');
    return stored ? parseThemePreference(stored) : null;
  } catch {
    return null;
  }
}

function mirrorPreference(preference: ThemePreference): void {
  // kv-store unavailable: the theme still applies for this session.
  writeLocalPref('theme.preference', preference);
}

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [mirrored] = React.useState(readMirroredPreference);
  const [preference, setPreferenceState] = React.useState<ThemePreference>(mirrored ?? DEFAULT_THEME_PREFERENCE);
  const scheme = useColorScheme();

  React.useEffect(() => {
    if (mirrored) {
      // Mirrored before the move: the SecureStore copy is stale, so drop it.
      dropSecureStoreCopy('theme.preference');
      return;
    }
    let cancelled = false;
    // An install from before local prefs kept it in SecureStore only: move it over once.
    void migrateFromSecureStore('theme.preference').then((stored) => {
      if (cancelled || !stored) return;
      setPreferenceState(parseThemePreference(stored));
    });
    return () => {
      cancelled = true;
    };
  }, [mirrored]);

  const setPreference = React.useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    mirrorPreference(next);
  }, []);

  const themeId = resolveThemePreference(preference, scheme === 'dark' ? 'dark' : 'light');
  const value = React.useMemo(() => ({ preference, themeId, setPreference }), [preference, themeId, setPreference]);

  return (
    <AppThemeContext.Provider value={value}>
      <ThemeProvider themeId={themeId}>
        <StatusBarSync />
        <NavigationThemeSync>{children}</NavigationThemeSync>
      </ThemeProvider>
    </AppThemeContext.Provider>
  );
}
