// HOUP-921: the phone's player for core's sound door (core sound.ts). Plays
// small bundled files made from the same specs the web draws with Web Audio.
//
// expo-audio is native code that APKs from before this change lack, and its
// entry throws at import when the module is missing. So it is loaded only
// after requireOptionalNativeModule finds ExpoAudio; without it every sound is
// silent and nothing else changes. The native part arrives with the next APK.
//
// Audio mode: sounds mix with other apps and stay quiet when the phone is on
// silent or vibrate (expo-audio checks the ringer mode on Android too). The
// first sound waits for the mode, so it never pauses someone's music.
import { requireOptionalNativeModule } from 'expo';
import { reportError, setSoundPlayer, type SoundId } from '@homeup/core';

interface Player {
  seekTo: (seconds: number) => Promise<void>;
  play: () => void;
  volume: number;
}
interface ExpoAudio {
  createAudioPlayer: (source: number) => Player;
  setAudioModeAsync: (mode: { playsInSilentMode: boolean; interruptionMode: 'mixWithOthers' }) => Promise<void>;
}

/** The bundled files, read only once the native module is there. */
function file(id: SoundId): number {
  switch (id) {
    case 'comment.send':
      return require('../../../assets/sounds/comment-send.wav');
    case 'comment.land':
      return require('../../../assets/sounds/comment-land.wav');
    case 'comment.arrive':
      return require('../../../assets/sounds/comment-arrive.wav');
  }
}

let audio: ExpoAudio | null | undefined;
let mode: Promise<void> = Promise.resolve();
const players = new Map<SoundId, Player>();

function load(): ExpoAudio | null {
  if (audio !== undefined) return audio;
  audio = null;
  if (!requireOptionalNativeModule('ExpoAudio')) return audio;
  try {
    audio = require('expo-audio') as ExpoAudio;
    mode = audio
      .setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' })
      .catch((err: unknown) => reportError('sound: audio mode', err));
  } catch (err) {
    reportError('sound: load expo-audio', err);
    audio = null;
  }
  return audio;
}

setSoundPlayer((id) => {
  const a = load();
  if (!a) return;
  let p = players.get(id);
  if (!p) {
    p = a.createAudioPlayer(file(id));
    players.set(id, p);
  }
  const player = p;
  mode
    .then(() => player.seekTo(0))
    .then(() => player.play())
    .catch((err: unknown) => reportError('sound: play', err));
});
