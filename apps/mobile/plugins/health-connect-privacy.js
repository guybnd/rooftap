// The privacy page behind Health Connect's permission page (HOUP-1225).
//
// A tap on "privacy policy" there starts MainActivity with an action of its own (Android 14 and up: through the
// alias that the library's plugin adds), so that start opens the page. Google asks for it. The library's own Expo
// part registers the permission page itself.
//
// Native: takes effect from the next APK. No runtimeVersion bump: an older install has no Health data panel.
const { withMainActivity } = require('expo/config-plugins');

const MARK = 'HOUP-1225 Health Connect';
const CALL = `
    // ${MARK} (plugins/health-connect-privacy.js)
    // Android gives the same intent again when it draws the activity anew.
    if (savedInstanceState == null) houpHealthPrivacy(intent)`;
const methods = (privacyUrl) => `
  // ${MARK} (plugins/health-connect-privacy.js)
  override fun onNewIntent(intent: android.content.Intent) {
    super.onNewIntent(intent)
    houpHealthPrivacy(intent)
  }

  private fun houpHealthPrivacy(from: android.content.Intent?) {
    val asked = from?.action == "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" || from?.action == "android.intent.action.VIEW_PERMISSION_USAGE"
    if (!asked) return
    try {
      startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(${JSON.stringify(privacyUrl)})))
    } catch (e: android.content.ActivityNotFoundException) {
      // No browser on this phone: the app itself is open.
    }
  }
`;

/** Pure transform of MainActivity.kt, exported for tests. Once. */
function addHealthConnectPrivacy(source, privacyUrl) {
  if (source.includes(MARK)) return source;
  if (/fun onNewIntent\(/.test(source)) throw new Error('health-connect-privacy: MainActivity already has onNewIntent');
  const m = source.match(/super\.onCreate\([^)]*\)/);
  if (!m || !/fun onCreate\(savedInstanceState: /.test(source)) throw new Error('health-connect-privacy: no onCreate(savedInstanceState) in MainActivity');
  const at = m.index + m[0].length;
  const withCall = source.slice(0, at) + CALL + source.slice(at);
  const close = withCall.lastIndexOf('}');
  return withCall.slice(0, close) + methods(privacyUrl) + withCall.slice(close);
}

module.exports = function withHealthConnectPrivacy(config, { privacyUrl }) {
  if (!/^https:\/\//.test(privacyUrl ?? '')) throw new Error('health-connect-privacy: privacyUrl is not an https address');
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') throw new Error('health-connect-privacy: MainActivity is not Kotlin');
    cfg.modResults.contents = addHealthConnectPrivacy(cfg.modResults.contents, privacyUrl);
    return cfg;
  });
};
module.exports.addHealthConnectPrivacy = addHealthConnectPrivacy;
