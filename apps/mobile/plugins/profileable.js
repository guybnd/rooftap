// <profileable android:shell="true"/> in the app's manifest (HOUP-960).
//
// A Perfetto trace of the release app on a Pixel 8 showed 400-500 ms of main-thread work after the draw of
// every switch to Home and a 1.7 s draw on cold start, with no trace sections inside them. simpleperf refuses a
// release build that is not profileable. With this flag, `simpleperf` and Perfetto call stacks work over adb, so
// those blocks can be named. It opens nothing to other apps, and Google Play accepts it.
//
// Native: takes effect from the next APK. No runtimeVersion bump.
const { withAndroidManifest } = require('expo/config-plugins');

/** Pure transform of the parsed manifest, exported for tests. */
function addProfileable(manifest) {
  const app = manifest.manifest.application?.[0];
  if (!app) return manifest;
  const list = app.profileable ?? [];
  if (!list.some((p) => p.$?.['android:shell'] === 'true')) {
    app.profileable = [{ $: { 'android:shell': 'true' } }];
  }
  return manifest;
}

module.exports = function withProfileable(config) {
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults = addProfileable(cfg.modResults);
    return cfg;
  });
};
module.exports.addProfileable = addProfileable;
