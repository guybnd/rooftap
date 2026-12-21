// The root stack: section roots live in the (tabs) group, detail screens and Settings push over it.
// Every screen over the tabs sits in a CoverScreen, so a route from it to a tab page can take it from view
// at once (HOUP-1011, cover-screen.tsx). Every other push and pop, Back included, keeps the stack's own move.
import * as React from 'react';
import { Stack } from 'expo-router';
import { CoverScreen } from './cover-screen';

/** The root route that holds the tab pages (src/app/(tabs)). */
export const TABS_ROUTE = '(tabs)';

const STACK_OPTIONS = { headerShown: false } as const;

const screenLayout = ({ route, children }: { route: { name: string }; children: React.ReactElement }) => (
  <CoverScreen tabs={route.name === TABS_ROUTE}>{children}</CoverScreen>
);

export function RootStack() {
  return <Stack screenOptions={STACK_OPTIONS} screenLayout={screenLayout} />;
}
