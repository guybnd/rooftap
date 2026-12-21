// Content capture off for the app's window (HOUP-981).
//
// simpleperf on a Pixel 8 (release build) put 21% of the main thread's time during switches to Home in
// ViewRootImpl.notifyContentCaptureEvents -> MainContentCaptureSession.prepareViewStructures ->
// View.createAccessibilityNodeInfo -> View.findLabelForView -> ViewGroup.findViewByPredicateTraversal: for every
// changed view Android searches the whole tree for its label, so the cost grows with the square of the view
// count (Home has about 2,000). It runs even with Google's content capture service off, for the platform's own
// content protection. Rooftap feeds nothing to either, so the decor view and everything under it is left out.
// Two switches, because the Pixel 8 (Android 17) still ran the search with only the view flag set: the
// activity's ContentCaptureManager is turned off (API 29 and up; deprecated in API 37 but still honoured), and
// the decor view and everything under it is marked not important (API 30 and up). Autofill and accessibility services are separate and
// keep working.
//
// Native: takes effect from the next APK. No runtimeVersion bump: an older install keeps today's behaviour.
const { withMainActivity } = require('expo/config-plugins');

const MARK = 'HOUP-981 content capture off';
const CALL = `
    // ${MARK} (plugins/content-capture-off.js)
    houpContentCaptureOff()`;
const METHODS = `
  // ${MARK} (plugins/content-capture-off.js): called from onCreate and again from onPostCreate,
  // because the window's content capture session is set up between the two.
  override fun onPostCreate(savedInstanceState: android.os.Bundle?) {
    super.onPostCreate(savedInstanceState)
    houpContentCaptureOff()
  }

  private fun houpContentCaptureOff() {
    if (android.os.Build.VERSION.SDK_INT >= 29) {
      @Suppress("DEPRECATION")
      getSystemService(android.view.contentcapture.ContentCaptureManager::class.java)?.setContentCaptureEnabled(false)
    }
    if (android.os.Build.VERSION.SDK_INT >= 30) {
      window.decorView.importantForContentCapture = android.view.View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS
    }
  }
`;

/**
 * Pure transform of MainActivity.kt, exported for tests: a call right after super.onCreate, and the
 * helper plus an onPostCreate that calls it again before the class's last brace. Once.
 */
function addContentCaptureOff(source) {
  if (source.includes(MARK)) return source;
  if (/fun onPostCreate\(/.test(source)) throw new Error('content-capture-off: MainActivity already has onPostCreate');
  const m = source.match(/super\.onCreate\([^)]*\)/);
  if (!m) throw new Error('content-capture-off: no super.onCreate(...) in MainActivity');
  const at = m.index + m[0].length;
  const withCall = source.slice(0, at) + CALL + source.slice(at);
  const close = withCall.lastIndexOf('}');
  if (close < 0) throw new Error('content-capture-off: no class body in MainActivity');
  return withCall.slice(0, close) + METHODS + withCall.slice(close);
}

/**
 * Test only: a perf build (APP_VARIANT=perf) made with PERF_CONTENT_CAPTURE=on keeps content capture on, so a
 * phone run can measure how much the app's own views cost with it, apart from this switch. Any other build ignores it.
 */
function keepContentCapture(env) {
  return env.APP_VARIANT === 'perf' && env.PERF_CONTENT_CAPTURE === 'on';
}

module.exports = function withContentCaptureOff(config) {
  if (keepContentCapture(process.env)) return config;
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') throw new Error('content-capture-off: MainActivity is not Kotlin');
    cfg.modResults.contents = addContentCaptureOff(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.addContentCaptureOff = addContentCaptureOff;
module.exports.keepContentCapture = keepContentCapture;
