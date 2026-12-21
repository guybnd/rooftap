import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { addContentCaptureOff } = require('./content-capture-off.js');

// The SDK 57 template's MainActivity.onCreate (expo-template-bare-minimum 57.0.36).
const ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }
}
`;

describe('content capture off', () => {
  it('turns content capture off after super.onCreate and again in onPostCreate, once', () => {
    const once = addContentCaptureOff(ACTIVITY);
    expect(once).toMatch(/super\.onCreate\(null\)\n\s+\/\/ HOUP-981 content capture off[^\n]*\n\s+houpContentCaptureOff\(\)/);
    expect(once).toMatch(/override fun onPostCreate\(savedInstanceState: android\.os\.Bundle\?\) \{\n\s+super\.onPostCreate\(savedInstanceState\)\n\s+houpContentCaptureOff\(\)/);
    expect(once).toContain('ContentCaptureManager::class.java)?.setContentCaptureEnabled(false)');
    expect(once).toContain('importantForContentCapture = android.view.View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS');
    // The helper sits inside the class: the file still ends with the class's own brace.
    expect(once.trimEnd().endsWith('}')).toBe(true);
    expect(once.indexOf('private fun houpContentCaptureOff')).toBeGreaterThan(once.indexOf('super.onCreate(null)'));
    expect(addContentCaptureOff(once)).toBe(once);
  });

  it('fails the build when MainActivity has no super.onCreate', () => {
    expect(() => addContentCaptureOff('class MainActivity')).toThrow('no super.onCreate');
  });
});
