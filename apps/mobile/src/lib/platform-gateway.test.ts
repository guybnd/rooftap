// The phone reaches platform and device services through two gateways
// (HOUP-869, gateway audit): lib/platform/ (updates, push, app info, links,
// sign-in browser, share intent, background tasks) and lib/device/ (secure
// storage, pickers, files, share sheet, crypto, location, keep awake, speech,
// screen lock). A swap of any of these changes those files only. This fails an
// import of one of these modules anywhere else in the phone app or packages/ui
// (haptics already has its own gateway in packages/ui/src/lib/haptics.native.ts).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');

const GATED = [
  'expo-application',
  'expo-audio',
  'expo-auth-session',
  'expo-constants',
  'expo-crypto',
  'expo-document-picker',
  'expo-file-system',
  'expo-haptics',
  'expo-image-picker',
  'expo-keep-awake',
  'expo-linking',
  'expo-location',
  'expo-notifications',
  'expo-secure-store',
  'expo-share-intent',
  'expo-sharing',
  'expo-screen-orientation',
  'expo-speech-recognition',
  'expo-system-ui',
  'expo-task-manager',
  'expo-updates',
  'expo-web-browser',
  'react-native-health-connect',
];
const GATEWAY_DIRS = ['apps/mobile/src/lib/platform/', 'apps/mobile/src/lib/device/'];
const OTHER_GATEWAYS = new Set(['packages/ui/src/lib/haptics.native.ts']);
/** `requireOptionalNativeModule` from expo reaches native code too. */
const NATIVE_LOADER = /\brequireOptionalNativeModule\b|\brequireNativeModule\b/;

function sourceFiles(): string[] {
  return execFileSync('git', ['ls-files', 'apps/mobile/src', 'apps/mobile/index.js', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.(ts|tsx|js|jsx)$/.test(f) && !/\.test\.(ts|tsx|js|jsx)$/.test(f) && !f.startsWith('apps/mobile/src/test/'));
}

const isGateway = (file: string) => GATEWAY_DIRS.some((d) => file.startsWith(d)) || OTHER_GATEWAYS.has(file);
const specifier = new RegExp(`(from\\s+|require\\(\\s*|import\\(\\s*|^\\s*import\\s+)['"](${GATED.join('|')})(/[\\w/-]+)?['"]`);

describe('phone platform and device services go through lib/platform and lib/device', () => {
  it('finds the source files and the gateways', () => {
    const files = sourceFiles();
    expect(files.length).toBeGreaterThan(300);
    expect(files.filter(isGateway).length).toBeGreaterThan(10);
  });

  it('imports platform and device modules only in a gateway', () => {
    const found: string[] = [];
    for (const file of sourceFiles()) {
      if (isGateway(file)) continue;
      readFileSync(path.join(repoRoot, file), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (specifier.test(line) || NATIVE_LOADER.test(line)) found.push(`${file}:${i + 1}`);
        });
    }
    expect(found).toEqual([]);
  });

  it('the check sees the shapes it means', () => {
    for (const code of [
      "import * as Updates from 'expo-updates';",
      "import { File } from 'expo-file-system/legacy';",
      "const Location = await import('expo-location');",
      "const mod = require('expo-speech-recognition');",
      "import 'expo-notifications';",
    ]) {
      expect(specifier.test(code), code).toBe(true);
    }
    expect(specifier.test("import { Image } from 'expo-image';")).toBe(false);
  });
});
