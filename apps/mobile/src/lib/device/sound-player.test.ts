// HOUP-921: phones from before the expo-audio APK lack the native module. The
// player must then stay silent, never load expo-audio, and never throw.
import { afterEach, describe, expect, it, vi } from 'vitest';

const loaded = vi.fn();
vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('expo-audio', () => {
  loaded();
  throw new Error('expo-audio must not load without its native module');
});

import { playSound, setSoundPlayer } from '@homeup/core';

afterEach(() => setSoundPlayer(null));

describe('phone sound player without the native module', () => {
  it('registers a player that stays silent and never loads expo-audio', async () => {
    await import('./sound-player');
    expect(() => {
      playSound('comment.send');
      playSound('comment.land');
      playSound('comment.arrive');
    }).not.toThrow();
    expect(loaded).not.toHaveBeenCalled();
  });
});
