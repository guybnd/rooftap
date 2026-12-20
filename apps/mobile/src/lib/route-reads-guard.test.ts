// usePathname() renders its caller again on every page change, in the tap's
// commit. The hosts that stay mounted over every page (capture sheet, chat
// pop-up, comments sheet, cook heads, What's new, the notification ask, the
// data cache) read the path through lib/route-now.ts instead: a change
// listener with no render, or a select that renders only when its value
// changes. This list only shrinks: a new reader belongs in a small leaf that
// must follow every page (the tab bar), never in a big host or a screen.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const src = path.resolve(__dirname, '..');

const ALLOWED = [
  'app/_layout.tsx', // useShowTabBar and PopGrowNoteReset: small leaves.
  'components/nav/primary-tab-bar.tsx',
  'components/nav/section-switcher-sheet.tsx',
  'components/nav/use-tab-bar-sections.ts',
  'features/settings/panels/navigation-settings.tsx',
  'lib/route-now.ts', // RouteNow, the one reader for the hosts.
  'lib/use-auth-guard.ts', // In RootEffects, a leaf that renders nothing.
  'lib/use-module-route-guard.ts', // In ModuleRouteGuard, a leaf that renders nothing.
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

/** The file without its comments: a comment may name the hook. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('path reads', () => {
  it('call usePathname() only in the leaves that must follow every page', () => {
    const readers = files(src)
      .filter((f) => /\busePathname\s*(\(|as\b)/.test(code(readFileSync(f, 'utf8'))))
      .map((f) => path.relative(src, f).split(path.sep).join('/'))
      .sort();
    expect(readers.filter((f) => !ALLOWED.includes(f))).toEqual([]);
  });
});
