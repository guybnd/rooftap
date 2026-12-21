// QA only: `mobile://dev-theme?pref=graphite:dark` sets the look and goes
// Home, so a frame run (scripts/emulator-check/frame-scan.mjs) can measure
// one build under Pop and Graphite without tapping through Appearance. Dev
// and perf variants only (lib/dev-sign-in.ts): the store app goes to Home and
// ignores the link.
import * as React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { isThemePreference } from '@homeup/core';
import { Application } from '@/lib/platform/application';
import { isDevVariant } from '@/lib/dev-sign-in';
import { useAppTheme } from '@/lib/theme-context';

export default function DevThemeScreen() {
  const { pref } = useLocalSearchParams<{ pref?: string }>();
  const { setPreference } = useAppTheme();
  const allowed = isDevVariant(Application.applicationId);
  const valid = allowed && isThemePreference(pref);
  React.useEffect(() => {
    if (valid) setPreference(pref);
  }, [valid, pref, setPreference]);
  return <Redirect href="/" />;
}
