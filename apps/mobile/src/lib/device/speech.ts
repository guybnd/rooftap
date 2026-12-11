// Phone device gateway (HOUP-869). The app reaches the device's storage, pickers,
// files and share sheet only through lib/device/, so a swap changes these files
// and nothing else (platform-gateway.test.ts).

export type SpeechModule = typeof import('expo-speech-recognition');

// Loaded lazily so a build without the native module never crashes on import.
export function loadSpeech(): SpeechModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech-recognition') as SpeechModule;
    return mod.ExpoSpeechRecognitionModule?.isRecognitionAvailable?.() ? mod : null;
  } catch {
    return null;
  }
}
