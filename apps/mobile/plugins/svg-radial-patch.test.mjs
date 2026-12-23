// react-native-svg's Brush (Android) builds a RadialGradient with radius 0 for
// a gradient on a shape with no size, and Android throws "ending radius must
// be > 0" while drawing: the app crashed on launch (HOUP-1004). The fix lives
// in patches/react-native-svg+<version>.patch, applied by patch-package on
// install. This test fails when the installed Brush lacks the guard, for
// example after a react-native-svg upgrade that dropped the patch.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkg = require.resolve('react-native-svg/package.json');
const brush = path.join(path.dirname(pkg), 'android/src/main/java/com/horcrux/svg/Brush.java');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('react-native-svg radial gradient patch', () => {
  it('is applied: a radial gradient with no radius paints a plain colour', () => {
    const src = readFileSync(brush, 'utf8');
    expect(src).toMatch(/if \(!\(rx > 0\) \|\| !\(ry > 0\)\) \{[\s\S]*?paint\.setShader\(null\);[\s\S]*?return;/);
  });

  it('matches the installed version', () => {
    const { version } = require('react-native-svg/package.json');
    expect(readdirSync(path.join(root, 'patches'))).toContain(`react-native-svg+${version}.patch`);
  });
});
