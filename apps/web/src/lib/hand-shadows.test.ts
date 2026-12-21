// Pop stickers have one source (core pop-sticker.ts): the phone builds them
// with `Sticker` / `stickerStyle` (@homeup/ui), the web with `Sticker` /
// `stickerAttrs` (components/ui/sticker.tsx) or the `--pop-drop-*` variables
// in globals.css. A screen that writes a hard shadow by hand
// ("3px 4px 0px 0px #161616") is a sticker the next theme or press change
// has to find and fix one by one, which is how the Pop press came to touch
// 34 files (Dec 7 2026). This test fails on a new one.
//
// CSS: globals.css may still spell sizes that are not in POP_DROPS, but a
// named size is written as its variable.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';
import { POP_DROPS } from '@homeup/core';

const repoRoot = path.resolve(__dirname, '../../../..');
const ROOTS = ['packages/ui/src', 'apps/mobile/src', 'apps/web/src'];

/** Files that may spell a hard shadow, and why. */
const ALLOWED: Record<string, string> = {
  // Reads and writes the shadow strings that stickerStyle produces.
  'packages/ui/src/lib/pop-drop.ts': 'parses hard shadows',
  // Two shadows in one (a list group's edge row by row): not a sticker.
  'packages/ui/src/theme/sketch.tsx': 'usePopGroupFrame draws a double edge',
};

const HAND_SHADOW = /\d+px \d+px 0(?:px)? (?:0(?:px)? )?(?:[#$'`a-z]|var\()/;

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
  }
}

describe('hand-written hard shadows', () => {
  it('no screen or component writes a sticker drop by hand', () => {
    const files: string[] = [];
    for (const root of ROOTS) walk(path.join(repoRoot, root), files);
    const found: string[] = [];
    for (const file of files) {
      const rel = path.relative(repoRoot, file).split(path.sep).join('/');
      if (ALLOWED[rel]) continue;
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const code = line.replace(/\/\/.*$/, '');
          if (/^\s*\*/.test(code)) return;
          if (HAND_SHADOW.test(code)) found.push(`${rel}:${i + 1}`);
        });
    }
    expect(found, 'Use Sticker / stickerStyle (phone) or stickerAttrs (web) with a drop from core POP_DROPS').toEqual([]);
  });

  // Soft shadows have one source too (core SOFT_DROPS, theme-kit.ts) so a
  // soft theme (Graphite) keeps the same rule. A blurred shadow written in a
  // screen ("0 6px 18px ...", or Tailwind's "shadow-[0_6px_18px_...]") fails,
  // except these older ones, which only leave this list. A stale entry only
  // warns (scripts/guard-baseline.mjs), so merge order cannot break main.
  it('no screen or component writes a soft shadow by hand', () => {
    const SOFT_BASELINE = [
      'apps/web/src/components/ui/card.tsx',
      'apps/web/src/components/cook/cook-heads.tsx',
      'apps/web/src/app/rewards/card-face.tsx',
    ];
    const SOFT_SHADOW = /(?:^|[^\w.-])-?\d+(?:px)?[ _]-?\d+px[ _][1-9]\d*px/;
    const files: string[] = [];
    for (const root of ROOTS) walk(path.join(repoRoot, root), files);
    const found = new Set<string>();
    for (const file of files) {
      const rel = path.relative(repoRoot, file).split(path.sep).join('/');
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line) => {
          const code = line.replace(/\/\/.*$/, '');
          if (/^\s*\*/.test(code)) return;
          if (SOFT_SHADOW.test(code)) found.add(rel);
        });
    }
    checkBaseline({ name: 'hand-shadows SOFT_BASELINE', counts: found, baseline: SOFT_BASELINE, fix: 'Use Sticker (kind soft) or the --soft-drop-* variables, from core SOFT_DROPS' });
  });

  it('globals.css writes each named drop size as its variable', () => {
    const css = readFileSync(path.join(repoRoot, 'apps/web/src/app/globals.css'), 'utf8');
    const found: string[] = [];
    css.split('\n').forEach((line, i) => {
      for (const [name, [dx, dy]] of Object.entries(POP_DROPS)) {
        const literal = new RegExp(`box-shadow:[^;]*?(?<!, )\\b${dx}px ${dy}px 0`);
        if (literal.test(line) && !line.includes(`var(--pop-drop-${name}`)) found.push(`globals.css:${i + 1} (${name})`);
      }
    });
    expect(found).toEqual([]);
  });

  it('a Pop night rule never repeats a sticker drop just to change its colour', () => {
    // Night colours come from the tone variables (core popToneCssVars): a
    // drop reads var(--pop-tone-glow) and is right in both schemes.
    // Comments blanked (same length, so line numbers hold): a comment that names pop-night is not a selector.
    const css = readFileSync(path.join(repoRoot, 'apps/web/src/app/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
    const found: string[] = [];
    const sizes = Object.keys(POP_DROPS).join('|');
    const drop = new RegExp(`box-shadow:[^;]*var\\(--pop-drop-(?:${sizes})\\b`);
    const rule = /([^{}]+)\{([^{}]*)\}/g;
    for (const m of css.matchAll(rule)) {
      if (!m[1].includes('[data-theme="pop-night"]')) continue;
      // A sized drop (--pop-drop-m); the press colour --pop-drop-ink is not a drop.
      if (drop.test(m[2])) {
        const line = css.slice(0, m.index).split('\n').length;
        found.push(`globals.css:${line}`);
      }
    }
    expect(found).toEqual([]);
  });
});
