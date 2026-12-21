import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { addPropsDiffing } = require('./props-diffing.js');

const MAIN = `package com.homeup.mobile

import android.app.Application

class MainApplication : Application(), ReactApplication {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }
}
`;

describe('props diffing plugin', () => {
  it('turns the flag on right after React Native loads, once', () => {
    const out = addPropsDiffing(addPropsDiffing(MAIN));
    expect(out.match(/dangerouslyForceOverride/g)).toHaveLength(1);
    expect(out).toContain('override fun enablePropsUpdateReconciliationAndroid(): Boolean = true');
    expect(out.indexOf('loadReactNative(this)')).toBeLessThan(out.indexOf('dangerouslyForceOverride'));
    expect(out.indexOf('dangerouslyForceOverride')).toBeLessThan(out.indexOf('ApplicationLifecycleDispatcher'));
    expect(out).toContain('import com.facebook.react.internal.featureflags.ReactNativeFeatureFlags\n');
    expect(out).toContain('import com.facebook.react.internal.featureflags.ReactNativeNewArchitectureFeatureFlagsDefaults\n');
  });

  it('fails the build when MainApplication changes shape, rather than skip the flag quietly', () => {
    expect(() => addPropsDiffing('package x\nclass A {}\n')).toThrow(/loadReactNative/);
  });
});
