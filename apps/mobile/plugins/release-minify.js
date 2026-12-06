// Turns on R8 (shrinking and obfuscation) for release builds.
//
// Google Play flags an app whose DEX code is barely obfuscated ("DEX code
// optimization is below our threshold"; 1.5.0 had 1%). The prebuild template
// reads `android.enableMinifyInReleaseBuilds` from gradle.properties, so this
// plugin sets it and adds our own keep rules to proguard-rules.pro.
//
// Resource shrinking stays off: React Native looks up bundled images by name
// at run time, which R8's resource shrinker cannot see.
//
// Most libraries ship their own keep rules (React Native, expo-modules-core,
// Firebase, worklets). The rules below cover the few that reach classes by
// name without shipping rules. Each one names the reason.
//
// R8 writes android/app/build/outputs/mapping/release/mapping.txt. An AAB
// carries it inside, so Play shows readable native stack traces. JS crashes
// (the error screen's reports) come from Hermes and are not affected.
//
// Lives in a plugin because prebuild regenerates android/ on every build.
const { withGradleProperties, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const MARKER = '# rooftap-release-minify';

const KEEP_RULES = `
${MARKER}
# react-native-gesture-handler loads its generated module info by class name.
-keep class **$$ReactModuleInfoProvider { *; }
# The Android widget library: its provider, task service and render code are
# reached from the manifest, headless JS and widget XML.
-keep class com.reactnativeandroidwidget.** { *; }
# react-native-keyboard-controller calls StatusBarModule methods by name.
-keep class com.facebook.react.modules.statusbar.StatusBarModule { public *; }
# Hermes reaches these from C++ (React Native template rules).
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.jni.** { *; }
`;

const PROPS = {
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'false',
};

/** Pure transform of gradle.properties items, exported for tests. */
function applyMinifyProperties(items) {
  const kept = items.filter((item) => !(item.type === 'property' && item.key in PROPS));
  for (const [key, value] of Object.entries(PROPS)) kept.push({ type: 'property', key, value });
  return kept;
}

/** Pure transform of proguard-rules.pro, exported for tests. */
function applyKeepRules(rules) {
  if (rules.includes(MARKER)) return rules;
  return `${rules.trimEnd()}\n${KEEP_RULES}`;
}

function withReleaseMinify(config) {
  config = withGradleProperties(config, (cfg) => {
    cfg.modResults = applyMinifyProperties(cfg.modResults);
    return cfg;
  });
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      fs.writeFileSync(file, applyKeepRules(current));
      return cfg;
    },
  ]);
}

module.exports = withReleaseMinify;
module.exports.applyMinifyProperties = applyMinifyProperties;
module.exports.applyKeepRules = applyKeepRules;
module.exports.MARKER = MARKER;
