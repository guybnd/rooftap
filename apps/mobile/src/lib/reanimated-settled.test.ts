import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { stopSettledHandBack } from './reanimated-settled';

const require = createRequire(import.meta.url);
const pkg = (file: string) => readFileSync(require.resolve(`react-native-reanimated/${file}`), 'utf8');

describe('stopSettledHandBack (HOUP-915)', () => {
  it('stops the settled props going back to React, also on a timer that already runs', () => {
    const getSettledUpdates = vi.fn(() => [{ viewTag: 1, styleProps: { opacity: 0 } }]);
    const sync = vi.fn(() => getSettledUpdates());
    const gc = { syncPropsBackToReact: sync, registerInterval: vi.fn(), unregisterInterval: vi.fn(), intervalId: 7 as unknown };
    expect(stopSettledHandBack(gc)).toBe(true);
    gc.syncPropsBackToReact();
    gc.registerInterval();
    expect(getSettledUpdates).not.toHaveBeenCalled();
    expect(gc.unregisterInterval).toHaveBeenCalledTimes(1);
  });

  // The fix reaches into Reanimated: an upgrade that moves or renames these parts must fail here, not on a phone.
  it('matches the Reanimated the app ships', () => {
    const src = pkg('src/PropsRegistryGarbageCollector.ts');
    for (const name of ['export const PropsRegistryGarbageCollector', 'syncPropsBackToReact()', 'registerInterval()', 'unregisterInterval()', 'intervalId:']) {
      expect(src).toContain(name);
    }
    // Metro reads the package's `src` (its react-native field), the module this file patches.
    expect(JSON.parse(pkg('package.json'))['react-native']).toBe('src/index');
    // The interval is bound when the first animated view mounts: the patch must be in place before that.
    expect(src).toMatch(/setInterval\(\s*this\.syncPropsBackToReact\.bind\(this\)/);
    // Reanimated's components use that same file, with no platform twin.
    expect(pkg('src/createAnimatedComponent/AnimatedComponent.tsx')).toContain("from '../PropsRegistryGarbageCollector'");
    expect(() => require.resolve('react-native-reanimated/src/PropsRegistryGarbageCollector.native.ts')).toThrow();
    // Old props are only deleted where the hand-back reads them: with it off, native keeps the latest until unmount.
    const cpp = pkg('Common/cpp/reanimated/NativeModules/ReanimatedModuleProxy.cpp');
    expect(cpp.match(/getUpdatesOlderThanTimestamp\(/g)).toHaveLength(1);
    // Once a Reanimated upgrade turns the flag off by default, this patch can go.
    expect(JSON.parse(pkg('src/featureFlags/staticFlags.json')).FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS).toBe(true);
  });

  it('is loaded by the app layout, at module scope, not by widget or notification tasks', () => {
    const layout = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
    expect(layout).toMatch(/^import '@\/lib\/reanimated-settled';$/m);
    const entry = readFileSync(new URL('../../index.js', import.meta.url), 'utf8');
    expect(entry).not.toContain('reanimated-settled');
  });
});
