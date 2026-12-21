// A bare `@expo-google-fonts/<family>` import requires every weight's .ttf
// of that family (about 66 files, 5.9 MB across the families the app uses),
// and Metro bundles each one into the APK and the OTA. Import each weight
// from its own subpath instead: '@expo-google-fonts/geist/500Medium'.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const src = path.resolve(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.(tsx?|jsx?)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

/** A family's bare import or require: no weight subpath after the family name. */
const BARE_FONT_IMPORT = /(?:from\s+|require\(\s*|import\(\s*)['"]@expo-google-fonts\/[a-z0-9-]+['"]/;

describe('Google font imports', () => {
  it('spots a bare family import and allows a weight subpath', () => {
    expect(BARE_FONT_IMPORT.test(`import { Geist_500Medium } from '@expo-google-fonts/geist';`)).toBe(true);
    expect(BARE_FONT_IMPORT.test(`const f = require('@expo-google-fonts/geist-mono');`)).toBe(true);
    expect(BARE_FONT_IMPORT.test(`import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';`)).toBe(false);
  });

  it('take each weight from its subpath, never the whole family', () => {
    const bare = files(src)
      .filter((f) => BARE_FONT_IMPORT.test(readFileSync(f, 'utf8')))
      .map((f) => path.relative(src, f).split(path.sep).join('/'));
    expect(bare).toEqual([]);
  });
});
