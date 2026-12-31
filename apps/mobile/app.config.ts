import type { ExpoConfig } from 'expo/config';
import { withGradleProperties } from 'expo/config-plugins';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// HOUP-130: APP_VARIANT=development installs alongside the release build as
// a distinct app (own package, name, icon tint) instead of replacing it, so
// a dev-client build tethered to Metro never doubles as the daily-use app.
const IS_DEV = process.env.APP_VARIANT === 'development';
// HOUP-976: APP_VARIANT=perf is a release-speed build for frame and timing
// runs on a phone (scripts/build-android.ps1 -Perf). Its own package installs
// next to the store and dev apps. It has no OTA updates, so it runs exactly
// the bundle it was built with, and it accepts the dev sign-in link, so a run
// signs in as the demo account instead of a real one.
const IS_PERF = process.env.APP_VARIANT === 'perf';
const PACKAGE = IS_DEV ? 'com.homeup.mobile.dev' : IS_PERF ? 'com.homeup.mobile.perf' : 'com.homeup.mobile';

// The Firebase config is not in the public repo. A build without it still
// works, it just has no FCM push. google-services.example.json shows the shape.
const HAS_GOOGLE_SERVICES = existsSync(join(__dirname, 'google-services.json'));

const config: ExpoConfig = {
  name: IS_DEV ? 'Rooftap Dev' : IS_PERF ? 'Rooftap Perf' : 'Rooftap',
  slug: 'mobile',
  version: '1.6.0',
  // iOS only. On Android, plugins/large-screens removes the manifest lock
  // (Android 16 ignores it on tablets and foldables, and Play flags it), and
  // phones stay portrait through a run-time lock (src/lib/device/portrait-lock.ts).
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'mobile',
  userInterfaceStyle: 'automatic',
  // Android window background (via expo-system-ui), seen before the first
  // React frame and behind any screen that hasn't drawn yet. Matches the
  // splash; theme-context.tsx retints it to the active theme at runtime.
  // Native: takes effect from the next APK build.
  backgroundColor: '#030406',
  ios: {
    icon: './assets/expo.icon',
    bundleIdentifier: PACKAGE,
  },
  android: {
    package: PACKAGE,
    // FCM binding for push (HOUP-154). Release-only: the Firebase project
    // registers com.homeup.mobile; the dev and perf variants have no entry and
    // the google-services plugin fails the build on a missing package.
    ...(IS_DEV || IS_PERF || !HAS_GOOGLE_SERVICES ? {} : { googleServicesFile: './google-services.json' }),
    adaptiveIcon: {
      backgroundColor: IS_DEV ? '#FCE3C2' : IS_PERF ? '#C9E8FF' : '#F5EE22',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Health's Activity reads these from Health Connect once the person turns
    // each kind on (lib/device/phone-health.ts). Google reviews every one, so
    // nothing here that the app does not read. Native: next APK.
    permissions: [
      'android.permission.health.READ_EXERCISE',
      'android.permission.health.READ_DISTANCE',
      'android.permission.health.READ_STEPS',
      'android.permission.health.READ_SLEEP',
      // A serving of a meal the person cooked, when they say so.
      'android.permission.health.WRITE_NUTRITION',
    ],
  },
  web: {
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  // EAS project link (push tokens + EAS builds/updates). Created via
  // `eas init`; safe to commit like any app identifier.
  owner: 'guybnd',
  extra: {
    eas: { projectId: '4a9e9340-0bd0-451a-bfbf-593a88495d82' },
    // The main-branch commit an OTA was built from, set by CI's publish step
    // (.github/workflows/ci.yml). It rides in the update's manifest, so the
    // app reads it with lib/build-info.ts. An inlined EXPO_PUBLIC_ variable
    // does not work here: Metro's transform cache ignores env values and kept
    // serving a screen bundled without it.
    gitSha: process.env.ROOFTAP_GIT_SHA || null,
  },
  // OTA updates (HOUP-168): release builds fetch JS-only bundles from the
  // `production` channel (see eas.json). The dev client (IS_DEV) carries no
  // updates config and keeps loading from Metro. The perf build (IS_PERF) has
  // none either: a timing run must measure the bundle it was built from.
  //
  // HOUP-294: runtimeVersion is a MANUAL pin, not the fingerprint policy —
  // the fingerprint hashed the prebuild-generated android/ dir in the main
  // tree, so CI and local publishes computed different runtimes and OTAs
  // silently never reached installed builds. Format: <SDK major>.<native rev>.
  // CONTRACT: bump this string whenever native code/deps change (new native
  // module, Expo SDK upgrade, config-plugin change) and ship a fresh APK.
  // JS-only changes must NOT bump it, or existing installs stop receiving OTAs.
  ...(IS_DEV
    ? {}
    : IS_PERF
    ? { updates: { enabled: false } }
    : {
        runtimeVersion: '57.11',
        updates: {
          url: 'https://u.expo.dev/4a9e9340-0bd0-451a-bfbf-593a88495d82',
          checkAutomatically: 'ON_LOAD',
          fallbackToCacheTimeout: 0,
          // EAS cloud builds inject the channel automatically from eas.json;
          // locally-built (gradlew) APKs do NOT get one, and without this
          // header the update server can't resolve a branch and 404s every
          // check. Baked here so sideloaded release builds update too.
          requestHeaders: { 'expo-channel-name': 'production' },
        },
      }),
  plugins: [
    'expo-router',
    // Signs release APKs with the private upload key when the build machine
    // has one configured, else with the debug key. See the plugin header.
    './plugins/release-signing',
    // R8 shrinking and obfuscation for release builds (Play's DEX check).
    './plugins/release-minify',
    // No orientation lock in the manifest, so tablets and foldables can turn.
    './plugins/large-screens',
    // Profileable by adb (HOUP-960), so simpleperf can sample the release app on a phone. Native: next APK.
    './plugins/profileable',
    // Content capture off for the app's window (HOUP-981): Android searched the whole view tree per changed view
    // after every frame, 21% of the main thread on switches to Home. Native: next APK.
    './plugins/content-capture-off',
    './plugins/props-diffing',
    // Health Connect: the library's own plugin lets its permission page start the app, and ours then opens the privacy page.
    'react-native-health-connect',
    ['./plugins/health-connect-privacy', { privacyUrl: `${process.env.EXPO_PUBLIC_OFFICIAL_SERVER_URL || 'https://homeup.vercel.app'}/privacy` }],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#030406',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    'expo-sharing',
    // Voice input for the Assistant (the mic in its composer): the phone's own
    // speech recognizer, asked for only when the person taps the mic.
    [
      'expo-speech-recognition',
      {
        microphonePermission: 'Rooftap uses the microphone when you tap the mic to ask the Assistant something.',
        speechRecognitionPermission: 'Rooftap turns what you say into text when you tap the mic to ask the Assistant.',
        androidSpeechServicePackages: ['com.google.android.googlequicksearchbox', 'com.google.android.as'],
      },
    ],
    // The Assistant asks where the phone is for one "near me" question at a
    // time, only while the app is open. No background location.
    [
      'expo-location',
      {
        locationWhenInUsePermission: 'Rooftap uses your location to find places near you when you ask the Assistant.',
        isAndroidBackgroundLocationEnabled: false,
        isIosBackgroundLocationEnabled: false,
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/images/icon.png',
        color: '#030406',
      },
    ],
    // HOUP-148: Android share-target intake. Single-share filters cover a
    // listing URL/text share and a viewing-invite `.ics`; the multi-share
    // filter covers one-or-more shared screenshots. No `application/pdf`
    // filter — raw PDF-file ingest is HOUP-215, so Rooftap intentionally
    // doesn't appear in the share sheet for a PDF.
    [
      'expo-share-intent',
      {
        androidIntentFilters: ['text/plain', 'image/*', 'text/calendar'],
        androidMultiIntentFilters: ['image/*'],
      },
    ],
    [
      'react-native-android-widget',
      {
        // Pop's widget letters its headings in Archivo Black; the plugin copies
        // the file into the APK's assets/fonts (runtimeVersion 57.10).
        fonts: [require.resolve('@expo-google-fonts/archivo-black/400Regular/ArchivoBlack_400Regular.ttf')],
        widgets: [
          {
            name: 'TodaysTasks',
            label: 'Skylight',
            // HOUP-110: widened from the read-only-tasks-list era (4x2) to fit
            // the summary strip + tasks + groceries sections; resizable up to
            // a larger dashboard-ish size, but never smaller than this floor.
            minWidth: '260dp',
            minHeight: '220dp',
            targetCellWidth: 4,
            targetCellHeight: 3,
            resizeMode: 'horizontal|vertical',
            maxResizeWidth: '400dp',
            maxResizeHeight: '400dp',
            description: 'Your day from Rooftap at a glance. Works offline.',
            previewImage: './assets/images/widget-preview-pop.png',
            updatePeriodMillis: 1800000,
          },
        ],
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: false,
  },
};

// Google Play refuses an upload whose versionCode is not higher than the last
// one, so versionCode follows `version`: 1.4.0 -> 10400, 1.4.1 -> 10401,
// 1.10.0 -> 11000. Raising `version` for a release is enough. versionCode is
// not native code: changing it needs no runtimeVersion bump.
const [verMajor, verMinor, verPatch] = config.version!.split('.').map(Number);
config.android!.versionCode = verMajor * 10000 + verMinor * 100 + verPatch;

// Prebuild writes android/gradle.properties with -Xmx2048m and a 512m
// metaspace; since the SDK 57 patch bump, expo-updates' KSP step and the
// release lint pass run out of metaspace on that and kill the Gradle daemon.
// Set here rather than in android/, which prebuild regenerates every build.
const GRADLE_JVM_ARGS =
  '-Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8';

// Health Connect's library needs Android 8 (API 26); Expo's own floor is 24.
const GRADLE_PROPERTIES: Record<string, string> = { 'org.gradle.jvmargs': GRADLE_JVM_ARGS, 'android.minSdkVersion': '26' };

export default withGradleProperties(config, (cfg) => {
  cfg.modResults = cfg.modResults.filter((item) => !(item.type === 'property' && item.key in GRADLE_PROPERTIES));
  for (const [key, value] of Object.entries(GRADLE_PROPERTIES)) cfg.modResults.push({ type: 'property', key, value });
  return cfg;
});
