// Reanimated's static flags live in this app's package.json and are read by its Android build
// (react-native-reanimated/android/build.gradle.kts), so they reach a phone with the next APK only.
// - ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS: opacity, transform and colour frames go straight to the
//   view, not through a shadow-tree commit per frame. A Pop or Graphite page switch animates every
//   sticker on two pages at once, the case Reanimated's performance guide names for this flag.
// - FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS stays at Reanimated's default (on). A Pixel 8 A/B
//   (Dec 20) put the return to Home about 60 ms faster with it on (330 vs 397 ms worst frame).
//   The blank Home it caused (HOUP-915) comes from the JS hand-back, which lib/reanimated-settled.ts
//   switches off on every APK, so that file must stay while this flag is on.
// ENABLE_SHARED_ELEMENT_TRANSITIONS cannot be on with the first flag: the build refuses it.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const pkg = JSON.parse(readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8')) as {
  reanimated?: { staticFeatureFlags?: Record<string, boolean> };
};
const flags = pkg.reanimated?.staticFeatureFlags ?? {};

describe('Reanimated static flags', () => {
  it('sends opacity and transform frames straight to the view', () => {
    expect(flags.ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS).toBe(true);
  });
  it('leaves the settled-animations flag at its faster default, with the JS hand-back off', () => {
    expect(flags.FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS ?? true).toBe(true);
    const layout = readFileSync(path.resolve(__dirname, '../app/_layout.tsx'), 'utf8');
    expect(layout).toMatch(/^import '@\/lib\/reanimated-settled';$/m);
  });
  it('leaves shared element transitions off, which the build refuses with the fast path', () => {
    expect(flags.ENABLE_SHARED_ELEMENT_TRANSITIONS ?? false).toBe(false);
  });
});
