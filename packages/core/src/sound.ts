// HOUP-921 (pick page "Sending a comment", sound=A): the one door for the
// app's sounds. Screens call playSound(id); each app plugs in its player once
// (web: Web Audio, apps/web lib/sound-player.ts; phone: expo-audio, apps/mobile
// lib/sound-player.ts). The Sounds switch in Settings is a device preference
// ('sounds.on', on by default): off silences every sound. Guy: "people must
// be able to turn the app's sound off", and later sounds use this switch.
import { readLocalPref, writeLocalPref } from './local-prefs';

/** One short, quiet sound: a tone that glides, a filtered noise sweep, or both. */
export interface SoundTone {
  from: number;
  to: number;
  ms: number;
  gain: number;
  delayMs?: number;
}
export interface SoundNoise extends SoundTone {
  filter: 'bandpass' | 'lowpass';
}
export interface SoundSpec {
  tones?: readonly SoundTone[];
  noise?: SoundNoise;
}

/** The mock's own sounds (option A): a soft whoosh as it leaves the box, a pop as it lands, a low pop for a reply. */
export const SOUNDS = {
  'comment.send': { noise: { from: 700, to: 2600, ms: 180, gain: 0.12, filter: 'bandpass' } },
  'comment.land': { tones: [{ from: 520, to: 820, ms: 70, gain: 0.18 }] },
  'comment.arrive': { tones: [{ from: 400, to: 620, ms: 80, gain: 0.14 }] },
} as const satisfies Record<string, SoundSpec>;

export type SoundId = keyof typeof SOUNDS;

export type SoundPlayer = (id: SoundId, spec: SoundSpec) => void;

let player: SoundPlayer | null = null;
let cached: boolean | null = null;
const listeners = new Set<(on: boolean) => void>();

/** Each app plugs in its player once, at startup. With none, sounds are silent. */
export function setSoundPlayer(next: SoundPlayer | null): void {
  player = next;
}

/** The Sounds switch. */
export function soundsEnabled(): boolean {
  if (cached === null) cached = readLocalPref('sounds.on') !== 'off';
  return cached;
}

export function setSoundsEnabled(on: boolean): void {
  cached = on;
  writeLocalPref('sounds.on', on ? 'on' : 'off');
  listeners.forEach((l) => l(on));
}

export function subscribeSounds(listener: (on: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Plays a sound when the switch is on and the app has a player. Never throws. */
export function playSound(id: SoundId): void {
  if (!player || !soundsEnabled()) return;
  try {
    player(id, SOUNDS[id]);
  } catch {
    // A sound that cannot play is skipped: it is never worth an error.
  }
}
