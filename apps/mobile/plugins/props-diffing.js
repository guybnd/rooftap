// Android sends only the props that changed (HOUP-993).
//
// React Native 0.86 ships `enablePropsUpdateReconciliationAndroid` off, so on
// Android every re-render sends a view all of its props again, also the ones
// that did not change. With the flag on, Fabric diffs the props of the core
// views (View, Text, Image, ScrollView, TextInput: the ones whose props name a
// diff target) and sends only what changed. That covers most of every screen.
// It does NOT cover react-native-svg: its shapes still get every prop and
// redraw on any re-render of their parent, so icons are kept from re-rendering
// by a memoised shared icon component instead (the icon work).
//
// The plugin adds one call after `loadReactNative(this)` in MainApplication:
// it keeps React Native's stable flags and turns on this one. Native: takes
// effect from the next APK, which needs an emulator pass (Reanimated writes
// props directly). No runtimeVersion bump; an older APK runs the same JS.
const { withMainApplication } = require('expo/config-plugins');

const MARK = '// homeup: props diffing (HOUP-993)';
const IMPORTS = [
  'import com.facebook.react.internal.featureflags.ReactNativeFeatureFlags',
  'import com.facebook.react.internal.featureflags.ReactNativeNewArchitectureFeatureFlagsDefaults',
];
const CALL = `    ${MARK}
    ReactNativeFeatureFlags.dangerouslyForceOverride(object : ReactNativeNewArchitectureFeatureFlagsDefaults() {
      override fun enablePropsUpdateReconciliationAndroid(): Boolean = true
    })`;

/** Pure transform of MainApplication.kt, exported for tests. Throws when it cannot find where to add the call. */
function addPropsDiffing(src) {
  if (src.includes(MARK)) return src;
  const load = /^(\s*)loadReactNative\(this\)\s*$/m;
  if (!load.test(src)) throw new Error('props-diffing: no loadReactNative(this) line in MainApplication.kt');
  let out = src.replace(load, (line) => `${line}\n${CALL}`);
  const missing = IMPORTS.filter((i) => !out.includes(i));
  if (missing.length) out = out.replace(/^(package [^\n]+\n)/m, `$1\n${missing.join('\n')}\n`);
  return out;
}

module.exports = function withPropsDiffing(config) {
  return withMainApplication(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') throw new Error('props-diffing: MainApplication must be Kotlin');
    cfg.modResults.contents = addPropsDiffing(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.addPropsDiffing = addPropsDiffing;
