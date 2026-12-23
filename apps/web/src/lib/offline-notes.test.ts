// What the missing connection means on a page is said by OfflineNote
// (packages/ui and apps/web components/ui), in words from core OFFLINE_NOTES.
// Before HOUP-1119 thirty places wrote their own icon and line, half of them
// said "Requires connection" on pages that work offline, and the Assistant
// said only "Offline". This fails on a new hand-written one: the no-signal
// icon outside the shared parts, or the words typed into a screen.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');

/** The shared parts: the app-wide banner, the "not saved yet" page and the note itself. */
const SHARED = new Set([
  'apps/mobile/src/components/offline-banner.tsx',
  'apps/web/src/components/offline-indicator.tsx',
  'apps/web/src/components/ui/offline-note.tsx',
  'apps/web/src/components/ui/page-loading.tsx',
  'packages/ui/src/components/offline-note.tsx',
  'packages/ui/src/components/page-loading.tsx',
]);

// The icon, "Offline" as a line of its own, or a sentence about it anywhere in the code, also in a prop or a string.
const BY_HAND = /\bWifiOff(Icon)?\b|>\s*Offline\s*<|\b(needs?|requires?) (a )?connection\b|\bunavailable offline\b|\byou(&apos;|'|\\')re offline\b/i;
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

it('no screen writes its own offline note', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/web/src', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('/icons/') && !f.includes('.test.') && !SHARED.has(f));
  expect(files.length).toBeGreaterThan(300);
  const found = files.filter((f) => BY_HAND.test(code(readFileSync(path.join(repoRoot, f), 'utf8'))));
  expect(found, 'Use <OfflineNote about="..." /> instead').toEqual([]);
});
