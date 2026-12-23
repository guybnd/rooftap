import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureLocalPrefs } from './local-prefs';
import { SOUNDS, playSound, setSoundPlayer, setSoundsEnabled, soundsEnabled } from './sound';

describe('sound door (HOUP-921)', () => {
  afterEach(() => {
    setSoundPlayer(null);
    configureLocalPrefs(null);
  });

  it('is on by default and plays through the plugged-in player', () => {
    const play = vi.fn();
    setSoundPlayer(play);
    expect(soundsEnabled()).toBe(true);
    playSound('comment.land');
    expect(play).toHaveBeenCalledWith('comment.land', SOUNDS['comment.land']);
  });

  it('the Sounds switch silences every sound and is kept on the device', () => {
    const kept = new Map<string, string>();
    configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k), keys: () => [...kept.keys()] });
    const play = vi.fn();
    setSoundPlayer(play);
    setSoundsEnabled(false);
    playSound('comment.send');
    expect(play).not.toHaveBeenCalled();
    expect(kept.get('rooftap-sounds')).toBe('off');
    setSoundsEnabled(true);
    playSound('comment.send');
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('never throws when a player fails', () => {
    setSoundPlayer(() => {
      throw new Error('no audio');
    });
    expect(() => playSound('comment.arrive')).not.toThrow();
  });

  it('keeps the mock values', () => {
    expect(SOUNDS['comment.send'].noise).toEqual({ from: 700, to: 2600, ms: 180, gain: 0.12, filter: 'bandpass' });
    expect(SOUNDS['comment.land'].tones[0]).toEqual({ from: 520, to: 820, ms: 70, gain: 0.18 });
    expect(SOUNDS['comment.arrive'].tones[0]).toEqual({ from: 400, to: 620, ms: 80, gain: 0.14 });
  });
});
