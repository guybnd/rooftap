// HOUP-68 scaffolded this as an unconditional redirect to /home. HOUP-69
// adds the real cold-boot gate: no stored server -> first-run picker; a
// stored server with no valid session -> login; otherwise straight to the
// app (on the "Open on launch" page), skipping the picker on every later launch (the "does it remember it"
// requirement).
//
// A first launch with no stored server opens sign-in against the official
// server, which offers "Use my own server" under it. Only a build with no
// official server opens on the picker.
//
// Cold-start fix: decides from the stored session's presence, not from
// auth.getSession(), which blocks on a token refresh round trip whenever the
// access token has expired (every launch more than an hour after the last).
// The client is still bound here so that refresh starts right away in the
// background.
import * as React from 'react';
import { Redirect, type Href } from 'expo-router';
import { getEnabledModules, launchSection } from '@homeup/core';
import { ScreenBackground } from '@homeup/ui';
import { OFFICIAL_SERVER_URL } from '@/lib/server-config';
import { takeBootGate } from '@/lib/boot-gate';
import { BootMark, discardBoot } from '@/lib/boot-timeline';
import { readDataCacheSnapshot } from '@/lib/legend/data-cache-snapshot';

/**
 * The page a signed-in start opens on: "Open on launch", else Home. Read from
 * what this phone kept of the person, so it adds no wait to the start (the
 * data cache above has already set the household's modules from the same copy).
 */
function launchPath(): string {
  return launchSection({ chosen: readDataCacheSnapshot()?.userSettings?.default_section, enabled: getEnabledModules() }).basePath;
}

export default function Index() {
  const [destination, setDestination] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      // Started early by the root layout (lib/boot-gate.ts): usually done by now.
      const { server, signedIn } = await takeBootGate();
      if (!server) {
        if (!cancelled) setDestination(OFFICIAL_SERVER_URL ? '/login' : '/server-picker');
        discardBoot();
        return;
      }
      const path = signedIn ? launchPath() : '/login';
      if (!cancelled) setDestination(path);
      // Startup timeline: only a start that opens on Home is kept.
      if (path !== '/home') discardBoot();
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Paint the theme's page surface while deciding: returning null left the
  // Stack's default (near-white) card showing, a white flash on every cold
  // start once the splash overlay faded.
  if (!destination) return <ScreenBackground />;
  return (
    <>
      <BootMark name="routeDecided" />
      <Redirect href={destination as Href} />
    </>
  );
}
