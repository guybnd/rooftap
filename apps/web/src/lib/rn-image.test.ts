// Pictures from a link or a file draw with CachedImage (packages/ui/src/components/cached-image.tsx).
// React Native's own Image keeps no shared memory or disk cache and decodes at
// the photo's full size, so an avatar in every task row was fetched and
// decoded again each time a row mounted (HOUP-980). CachedImage draws with
// expo-image: one memory and disk cache, decoded at the drawn size, reused in
// recycled rows. This test fails on a new Image imported from 'react-native'
// in the phone app or the UI kit.
//
// BASELINE holds the files that were left when CachedImage arrived
// (2026-12-20): none. It only shrinks; a stale entry only warns
// (scripts/guard-baseline.mjs), so merge order cannot break main. expo-image used directly (galleries,
// documents) is fine.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

const BASELINE: Record<string, number> = {};

// An import statement from 'react-native' that names Image (not ImageStyle, ImageBackground and the like).
const RN_IMPORT = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'react-native'/g;

function rnImageImports(text: string): number {
  let n = 0;
  for (const m of text.matchAll(RN_IMPORT)) {
    if (/^\s*import\s+type\b/.test(m[0])) continue;
    const names = m[1].split(',').map((s) => s.trim());
    if (names.some((name) => name === 'Image' || /^Image\s+as\s/.test(name))) n++;
  }
  return n;
}

function sourceFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
  return [...new Set(out.split('\n'))].filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes('/src/test/'));
}

describe("pictures draw with CachedImage, not react-native's Image", () => {
  const counts = new Map<string, number>();
  for (const file of sourceFiles()) {
    let text: string;
    try {
      text = readFileSync(path.join(repoRoot, file), 'utf8');
    } catch {
      continue;
    }
    const n = rnImageImports(text);
    if (n > 0) counts.set(file, n);
  }

  it('finds the pattern it guards', () => {
    expect(rnImageImports("import { Image, View } from 'react-native';")).toBe(1);
    expect(rnImageImports("import { ImageStyle, View } from 'react-native';")).toBe(0);
    expect(rnImageImports("import type { Image } from 'react-native';")).toBe(0);
  });

  it("adds no react-native Image", () => {
    checkBaseline({ name: 'rn-image BASELINE', counts, baseline: BASELINE, fix: 'Draw it with CachedImage from @homeup/ui' });
  });
});
