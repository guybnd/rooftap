// Takes the portrait lock out of the Android manifest.
//
// Android 16 ignores orientation and resizability limits on tablets and
// foldables, and Google Play flags an app that sets them. `orientation` in
// app.config.ts stays 'portrait' for iOS, so this removes what Expo writes
// for it on Android. Phones stay upright through a run-time lock instead
// (src/lib/device/portrait-lock.ts).
const { withAndroidManifest } = require('expo/config-plugins');

const LIMITS = ['android:screenOrientation', 'android:resizeableActivity'];

/** Pure transform of the parsed manifest, exported for tests. */
function removeOrientationLimits(manifest) {
  const app = manifest.manifest.application?.[0];
  if (app?.$) for (const attr of LIMITS) delete app.$[attr];
  for (const activity of app?.activity ?? []) {
    if (activity.$) for (const attr of LIMITS) delete activity.$[attr];
  }
  return manifest;
}

module.exports = function withLargeScreens(config) {
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults = removeOrientationLimits(cfg.modResults);
    return cfg;
  });
};
module.exports.removeOrientationLimits = removeOrientationLimits;
