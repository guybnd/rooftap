import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getModuleIdForPath, moduleRouteSegments } from '@homeup/core';

// Modules (.docs/modules.md): the root layout's route guard
// (use-module-route-guard.ts) sends anyone on a switched-off module's route
// to /home, using getModuleIdForPath. Every top-level route must be
// classified here, so a new screen can't ship without someone deciding which
// module it belongs to (or that it's platform and stays reachable with every
// module off). Lives in src/lib, not src/app: Expo Router bundles any file
// under src/app (see scripts/check-router-dir.mjs).
const EXPECTED: Record<string, string | null> = {
  // Modules: every section's base path and nav items, from the manifests.
  ...moduleRouteSegments(),
  // Platform
  home: null,
  settings: null,
  login: null,
  callback: null,
  'server-picker': null,
  // account basics: sign up, and the owner's invite link screen
  signup: null,
  invite: null,
  // adb sign-in for the dev build (lib/dev-sign-in.ts)
  'dev-sign-in': null,
  // QA film of the shared loading shape for the dev build (HOUP-719)
  'dev-loading-shape': null,
  // QA check that a draw order set on the UI thread holds (HOUP-987)
  // shared parts with no account, for speed comparisons on an emulator (HOUP-1046)
  'dev-bench': null,
  // look switch for frame scans on dev and perf builds (HOUP-977)
  'dev-theme': null,
};

const APP_DIR = fileURLToPath(new URL('../app', import.meta.url));

function topLevelRoutes(dir: string): string[] {
  const routes = new Set<string>();
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name;
    if (name.startsWith('_') || name.startsWith('+')) continue;
    // Groups like (tabs) don't add a path segment.
    if (entry.isDirectory() && name.startsWith('(')) {
      for (const r of topLevelRoutes(join(dir, name))) routes.add(r);
    } else if (entry.isDirectory()) {
      routes.add(name);
    } else if (/\.tsx?$/.test(name) && !/^index\./.test(name)) {
      routes.add(name.replace(/\.tsx?$/, ''));
    }
  }
  return [...routes];
}

describe('module ownership of mobile routes', () => {
  const routes = topLevelRoutes(APP_DIR);

  it('classifies every top-level route', () => {
    const unclassified = routes.filter((r) => !(r in EXPECTED));
    expect(unclassified, 'add these to EXPECTED with their module, or null for platform').toEqual([]);
  });

  it.each(routes.filter((r) => r in EXPECTED))('/%s belongs to the expected module', (route) => {
    expect(getModuleIdForPath(`/${route}`)).toBe(EXPECTED[route]);
    expect(getModuleIdForPath(`/${route}/some-id`)).toBe(EXPECTED[route]);
  });
});
