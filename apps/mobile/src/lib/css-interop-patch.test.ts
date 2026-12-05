// HOUP-678: tapping Month on the phone Calendar crashed a dev build. A class
// that sets a CSS variable (bg-background, shadow-sm, border-border...) added
// after a component's first render makes NativeWind's css-interop remount it
// and print an "upgrade warning" with the component's props. Its printer
// walked every prop, including a React element's _owner fiber, and reached
// expo-router's default navigation context, whose getters throw. The patch in
// patches/react-native-css-interop+*.patch makes the printer skip React
// elements and survive throwing getters. This test runs the real (patched)
// file and fails if a reinstall drops the patch.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const file = require.resolve('react-native-css-interop/dist/runtime/native/render-component.js');

function loadRenderComponent(log: (msg: string) => void) {
  const stubs: Record<string, unknown> = {
    react: { createElement: (type: unknown, props: unknown) => ({ type, props }) },
    'react-native': { Pressable: 'Pressable' },
    './globals': { containerContext: { Provider: 'ContainerProvider' } },
    './styles': { VariableContext: { Provider: 'VariableProvider' } },
  };
  const module = { exports: {} as Record<string, any> };
  runInNewContext(readFileSync(file, 'utf8'), {
    module,
    exports: module.exports,
    require: (id: string) => stubs[id],
    process: { env: { NODE_ENV: 'development' } },
    console: { log },
  });
  return module.exports;
}

// Like expo-router's NavigationStateContext default value.
const throwingContext = {
  get getKey(): never {
    throw new Error("Couldn't find a navigation context. Have you wrapped your app with 'NavigationContainer'?");
  },
};

describe('css-interop upgrade warning', () => {
  it('prints props whose children carry a fiber that reaches a throwing context', () => {
    const log = vi.fn();
    const { renderComponent, UpgradeState } = loadRenderComponent(log);
    const child = { $$typeof: Symbol.for('react.transitional.element'), type: 'Text', props: {}, _owner: { context: throwingContext } };
    const state = {
      canUpgradeWarn: true,
      pressable: UpgradeState.NONE,
      animated: UpgradeState.NONE,
      variables: UpgradeState.SHOULD_UPGRADE,
      containers: UpgradeState.NONE,
      originalProps: { className: 'bg-background shadow-sm', children: [child], extra: throwingContext },
    };
    expect(() => renderComponent('View', state, { children: [child] }, {}, {}, {})).not.toThrow();
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toContain('[React element]');
  });
});
