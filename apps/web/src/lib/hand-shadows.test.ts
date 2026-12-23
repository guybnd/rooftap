// Pop stickers have one source (core pop-sticker.ts): the phone builds them
// with `Sticker` / `stickerStyle` (@homeup/ui), the web with `Sticker` /
// `stickerAttrs` (components/ui/sticker.tsx) or the `--pop-drop-*` variables
// in globals.css. A screen that writes a hard shadow by hand
// ("3px 4px 0px 0px #161616") is a sticker the next theme or press change
// has to find and fix one by one, which is how the Pop press came to touch
// 34 files (Dec 7 2026). This test fails on a new one.
//
// CSS: globals.css writes a drop as its variable, never as a size, so every
// drop in the app is one of core POP_DROPS (Guy's pick "standard sizes").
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

// Also in Tailwind's form, `shadow-[4px_4px_0_var(--x)]`.
const HAND_SHADOW = /\d+px[ _]\d+px[ _]0(?:px)?[ _](?:0(?:px)?[ _])?(?:[#$'`a-z]|var\()/;

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
  }
}

/** Comments blanked at the same length, so line numbers hold. */
const blankComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

/** The lines of a stylesheet that spell a drop's size, or a press that moves by one. */
function handDrops(css: string): number[] {
  const size = String.raw`(?<![\w.(-])[1-9][\d.]*px`;
  const pair = new RegExp(String.raw`(?<![\d.](?:px)?\s+)${size}\s+${size}(?!\s+[1-9.])`);
  const token = new RegExp(String.raw`${size}\s+${size}\s+0`);
  const move = /translate\(\s*[1-9][\d.]*px\s*,\s*[1-9][\d.]*px/;
  const lines: number[] = [];
  for (const m of css.matchAll(/(?<=[;{\s])(box-shadow|translate|transform|--(?!card-shadow)[\w-]+)\s*:([^;{}]*)/g)) {
    const value = m[2].replace(/var\(--pop-drop-\w+, [^)]*\)/g, 'var()');
    const rule = m[1] === 'transform' ? move : m[1].startsWith('--') ? token : pair;
    if (rule.test(value)) lines.push(css.slice(0, m.index).split('\n').length);
  }
  return lines;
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

  // core hardDropOf takes any size, so it is only for the parts whose shadow is
  // not a sticker drop: the switch's own values and Marker sketch's short lip.
  it('no other part asks core hardDropOf for a size of its own', () => {
    const MAY = ['packages/ui/src/components/button.tsx', 'packages/ui/src/components/leading-tile.tsx'];
    const files: string[] = [];
    for (const root of ROOTS) walk(path.join(repoRoot, root), files);
    const found = files.map((f) => path.relative(repoRoot, f).split(path.sep).join('/')).filter((rel) => !MAY.includes(rel) && /\bhardDropOf\(/.test(readFileSync(path.join(repoRoot, rel), 'utf8')));
    expect(found, 'Use a named drop (core POP_DROPS)').toEqual([]);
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
          // Four hand-drawn corners (rounded-[16px_19px_15px_18px]) are not a shadow.
          const code = line.replace(/\/\/.*$/, '').replace(/rounded-\[[^\]]*\]/g, '');
          if (/^\s*\*/.test(code)) return;
          if (SOFT_SHADOW.test(code)) found.add(rel);
        });
    }
    checkBaseline({ name: 'hand-shadows SOFT_BASELINE', counts: found, baseline: SOFT_BASELINE, fix: 'Use Sticker (kind soft) or the --soft-drop-* variables, from core SOFT_DROPS' });
  });

  it('globals.css spells no drop size of its own', () => {
    // A theme's own --card-shadow token is a value of its table, not a part's.
    // Only a size with both offsets above 0 is a drop: `0 4px 0` is an edge,
    // and a pair followed by a blur is a soft shadow. Reads whole
    // declarations, so a shadow written over several lines counts too, and a
    // press that moves by a size of its own (translate) as well.
    const css = blankComments(readFileSync(path.join(repoRoot, 'apps/web/src/app/globals.css'), 'utf8'));
    expect(handDrops(css).map((line) => `globals.css:${line}`), 'Use var(--pop-drop-<size>), from core POP_DROPS').toEqual([]);
  });

  it('finds every way to write a drop size in CSS', () => {
    for (const bad of ['box-shadow: 3px 5px 0 0 red;', 'box-shadow: 3px 5px red;', 'box-shadow:\n  inset 0 0 0 1px red,\n  3px 5px 0 red;', 'translate: 3px 5px;', 'transform: translate(3px, 5px);', '--row-drop: 3px 5px 0 0 red;'])
      expect(handDrops(`a { ${bad} }`), bad).toHaveLength(1);
    for (const fine of ['box-shadow: 0 4px 0 0 red;', 'box-shadow: 1px 2px 6px red;', 'box-shadow: var(--pop-drop-m, 3px 4px) 0 0 red;', 'transform: translate(-3px, 5px);', '--card-shadow: 3px 4px 0 0 red;'])
      expect(handDrops(`a { ${fine} }`), fine).toEqual([]);
  });

  it('a Pop night rule never repeats a sticker drop just to change its colour', () => {
    // Night colours come from the tone variables (core popToneCssVars): a
    // drop reads var(--pop-tone-glow) and is right in both schemes.
    // Comments blanked (same length, so line numbers hold): a comment that names a look is not a selector.
    const css = blankComments(readFileSync(path.join(repoRoot, 'apps/web/src/app/globals.css'), 'utf8'));
    const found: string[] = [];
    const sizes = Object.keys(POP_DROPS).join('|');
    const drop = new RegExp(`box-shadow:[^;]*var\\(--pop-drop-(?:${sizes})\\b`);
    const rule = /([^{}]+)\{([^{}]*)\}/g;
    for (const m of css.matchAll(rule)) {
      if (!m[1].includes('[data-look="dark"]')) continue;
      // A sized drop (--pop-drop-m); the press colour --pop-drop-ink is not a drop.
      if (drop.test(m[2])) {
        const line = css.slice(0, m.index).split('\n').length;
        found.push(`globals.css:${line}`);
      }
    }
    expect(found).toEqual([]);
  });
});
