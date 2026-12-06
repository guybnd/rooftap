import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { applyMinifyProperties, applyKeepRules, MARKER } = require('./release-minify.js');

describe('applyMinifyProperties', () => {
  it('turns on R8 and keeps resource shrinking off, once', () => {
    const items = [
      { type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'false' },
      { type: 'property', key: 'hermesEnabled', value: 'true' },
    ];
    const out = applyMinifyProperties(applyMinifyProperties(items));
    const props = Object.fromEntries(out.filter((i) => i.type === 'property').map((i) => [i.key, i.value]));
    expect(props['android.enableMinifyInReleaseBuilds']).toBe('true');
    expect(props['android.enableShrinkResourcesInReleaseBuilds']).toBe('false');
    expect(props.hermesEnabled).toBe('true');
    expect(out.filter((i) => i.key === 'android.enableMinifyInReleaseBuilds')).toHaveLength(1);
  });
});

describe('applyKeepRules', () => {
  it('appends the keep rules once', () => {
    const template = '# react-native-reanimated\n-keep class com.swmansion.reanimated.** { *; }\n';
    const once = applyKeepRules(template);
    expect(once.startsWith(template.trimEnd())).toBe(true);
    expect(once).toContain(MARKER);
    expect(once).toContain('-keep class com.reactnativeandroidwidget.** { *; }');
    expect(applyKeepRules(once)).toBe(once);
  });
});
