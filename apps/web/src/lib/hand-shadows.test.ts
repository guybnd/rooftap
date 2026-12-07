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
});
