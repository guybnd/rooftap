import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { addHealthConnectPrivacy } = require('./health-connect-privacy.js');
const { addContentCaptureOff } = require('./content-capture-off.js');

const ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }
}
`;
const PAGE = 'https://home.example.com/privacy';

describe('Health Connect in MainActivity', () => {
  it('opens the privacy page for a start that asks for it, once, next to the other plugin', () => {
    const once = addHealthConnectPrivacy(addContentCaptureOff(ACTIVITY), PAGE);
    expect(once).toMatch(/super\.onCreate\(null\)\n\s+\/\/ HOUP-1225[^\n]*\n[^\n]*\n\s+if \(savedInstanceState == null\) houpHealthPrivacy\(intent\)/);
    expect(once).toContain('houpContentCaptureOff()');
    expect(once).toContain(`Uri.parse("${PAGE}")`);
    expect(once.split('{').length).toBe(once.split('}').length);
    expect(addHealthConnectPrivacy(once, PAGE)).toBe(once);
  });

  it('fails the build when MainActivity is not what it knows', () => {
    expect(() => addHealthConnectPrivacy('class MainActivity', PAGE)).toThrow('no onCreate');
  });

  // Without it the first switch in Settings > Health closes the app.
  it('leaves the permission page to the library, whose Expo part registers it', () => {
    const kt = readFileSync(require.resolve('react-native-health-connect/android-expo/src/main/java/expo/modules/healthconnect/HealthConnectPermissionReactActivityHandler.kt'), 'utf8');
    expect(kt).toContain('HealthConnectPermissionDelegate.setPermissionDelegate(');
    expect(require('react-native-health-connect/expo-module.config.json').android.path).toBe('android-expo');
  });

  it('is in app.config.ts', () => {
    expect(readFileSync(new URL('../app.config.ts', import.meta.url), 'utf8')).toContain("'./plugins/health-connect-privacy'");
  });
});
