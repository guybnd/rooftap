// Every radial gradient on the phone draws inside GlowSvg
// (packages/ui/src/primitives/glow-svg.tsx). On Android, react-native-svg
// throws "ending radius must be > 0" when a radial gradient comes out at size
// 0, and that crashed the app on launch (Dec 21, the demo household on main).
// GlowSvg draws its gradients only while it has a size above 0. This test
// fails a file in the phone app or the UI kit that draws a RadialGradient
// with no GlowSvg around it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

function sourceFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
  return [...new Set(out.split('\n'))].filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f));
}

/** Each `<RadialGradient` must sit inside a `<GlowSvg>`, not a plain `<Svg>`: the nearest Svg-like tag opened before it decides. */
export function unguardedRadials(text: string): number {
  let n = 0;
  for (const m of text.matchAll(/<RadialGradient\b/g)) {
    const before = text.slice(0, m.index);
    const glow = before.lastIndexOf('<GlowSvg');
    const svg = before.search(/<Svg\b(?![\s\S]*<Svg\b)/);
    if (glow < 0 || svg > glow) n += 1;
  }
  return n;
}

/** Radial gradients sized from their shape's own box (no gradientUnits="userSpaceOnUse"). */
export function boxRadials(text: string): number {
  let n = 0;
  for (const m of text.matchAll(/<RadialGradient\b[^>]*>/g)) if (!/gradientUnits="userSpaceOnUse"/.test(m[0])) n += 1;
  return n;
}

// A gradient sized from its shape's box got radius 0 on Android when
// react-native-svg gave an Ellipse an empty box (the first-run hero, HOUP-1004).
// New gradients are sized in user space. The section glow fills a full-size
// Rect and is left here; this list only shrinks (a stale entry only warns).
const BOX_BASELINE: Record<string, number> = {
  'packages/ui/src/components/section-glow.tsx': 2,
};

describe('radial gradients', () => {
  it('finds a gradient in a plain Svg and passes one in a GlowSvg', () => {
    expect(unguardedRadials('<Svg><Defs><RadialGradient id="a" /></Defs></Svg>')).toBe(1);
    expect(unguardedRadials('<GlowSvg><Defs><RadialGradient id="a" /></Defs></GlowSvg>')).toBe(0);
    expect(unguardedRadials('<GlowSvg><RadialGradient /></GlowSvg><Svg><Path /></Svg>')).toBe(0);
    expect(unguardedRadials('<GlowSvg></GlowSvg><Svg><RadialGradient /></Svg>')).toBe(1);
  });

  it('draw inside a GlowSvg in the phone app and the UI kit', () => {
    const bad = sourceFiles()
      .filter((f) => !f.endsWith('primitives/glow-svg.tsx'))
      .filter((f) => unguardedRadials(readFileSync(path.join(repoRoot, f), 'utf8')) > 0);
    expect(bad).toEqual([]);
  });

  it('are sized in user space, not from their shape', () => {
    const counts: Record<string, number> = {};
    for (const f of sourceFiles()) {
      const n = boxRadials(readFileSync(path.join(repoRoot, f), 'utf8'));
      if (n > 0) counts[f] = n;
    }
    checkBaseline({ name: 'glow-svg BOX_BASELINE', counts, baseline: BOX_BASELINE, fix: 'Give the RadialGradient numbers and gradientUnits="userSpaceOnUse"' });
  });
});
