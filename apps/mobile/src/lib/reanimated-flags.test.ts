// Reanimated's static flags live in this app's package.json and are read by its Android build
// (react-native-reanimated/android/build.gradle.kts), so they reach a phone with the next APK only.
// - ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS: opacity, transform and colour frames go straight to the
//   view, not through a shadow-tree commit per frame. A Pop or Graphite page switch animates every
//   sticker on two pages at once, the case Reanimated's performance guide names for this flag.
// - FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS off: settled props stay with Reanimated (HOUP-915,
//   lib/reanimated-settled.ts switches the JS side off for older APKs).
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
  it('keeps settled props with Reanimated', () => {
    expect(flags.FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS).toBe(false);
  });
  it('leaves shared element transitions off, which the build refuses with the fast path', () => {
    expect(flags.ENABLE_SHARED_ELEMENT_TRANSITIONS ?? false).toBe(false);
  });
});
