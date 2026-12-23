// Signing out of a shared browser or phone, and arriving on one (HOUP-1086).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_SNAPSHOT_KEY, cachePerson, resetCachePersonForTests, setCachePerson } from './cache-person';
import { LEAVE_LIMIT_MS, arriveOnDevice, configureDevicePerson, hasLeftDevice, leaveDevice, pushIsOn, sessionStarted, takePushBack } from './device-person';
import { configureStoreEnvironment } from './store-environment';
import { configureLocalPrefs, readLocalPref, writeLocalPref } from '../local-prefs';

const device = new Map<string, string>();
const pushOff = vi.fn<(other: boolean) => Promise<boolean>>();
const clearAnswers = vi.fn();

/** The app closes and opens again: what was in memory is gone. */
const restart = () => resetCachePersonForTests();
const snapshot = (who: string | null) => device.set(DATA_SNAPSHOT_KEY, JSON.stringify({ currentUserId: who }));

beforeEach(() => {
  device.clear();
  pushOff.mockReset().mockResolvedValue(true);
  clearAnswers.mockReset().mockImplementation(() => snapshot(null));
  resetCachePersonForTests();
  configureStoreEnvironment({ keyValue: { getItem: (k: string) => device.get(k) ?? null, setItem: (k: string, v: string) => void device.set(k, v) } } as never);
  configureDevicePerson({ pushOff, clearAnswers });
  configureLocalPrefs({ getItem: (k) => device.get(k) ?? null, setItem: (k, v) => void device.set(k, v), removeItem: (k) => void device.delete(k), keys: () => [...device.keys()] });
});

describe('leaveDevice', () => {
  it('turns pushes off with the session still there, and forgets saved answers', async () => {
    await arriveOnDevice('ann');
    await leaveDevice();
    expect(pushOff).toHaveBeenCalledExactlyOnceWith(false);
    expect(clearAnswers).toHaveBeenCalledOnce();
    // Clean, so the next person needs no second clean-up and no reload.
    restart();
    expect(await arriveOnDevice('ben')).toBe(false);
    expect(pushOff).toHaveBeenCalledOnce();
  });

  it('gives a person their pushes back when they return, once, and nobody else', async () => {
    await arriveOnDevice('ann');
    await leaveDevice();
    expect(takePushBack('ben')).toBe(false);
    expect(takePushBack('ann')).toBe(true);
    expect(takePushBack('ann')).toBe(false);
  });

  it('does not bring pushes back for someone who had them off', async () => {
    pushOff.mockResolvedValue(false);
    await arriveOnDevice('ann');
    await leaveDevice();
    expect(takePushBack('ann')).toBe(false);
  });

  it('never holds a sign-out up: offline it ends, and the next person finishes the job', async () => {
    vi.useFakeTimers();
    try {
      await arriveOnDevice('ann');
      pushOff.mockReturnValueOnce(new Promise(() => {}));
      const left = leaveDevice();
      await vi.advanceTimersByTimeAsync(LEAVE_LIMIT_MS);
      await left;
      restart();
      await arriveOnDevice('ben');
      expect(pushOff).toHaveBeenLastCalledWith(true);
      expect(takePushBack('ann')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

// A household fetch started before the sign-out answers during or after it.
describe('someone who has left', () => {
  it('is not brought back by a late answer or a refreshed token, only by a new sign-in', async () => {
    await arriveOnDevice('ann');
    writeLocalPref('care.mode', 'calendar');
    let pushEnded = (_had: boolean) => {};
    pushOff.mockReturnValueOnce(new Promise((resolve) => (pushEnded = resolve)));
    const leaving = leaveDevice();
    expect(hasLeftDevice('ann')).toBe(true);
    // The session still works for a moment: its events are about the old one.
    sessionStarted('ann', 'SIGNED_IN');
    await arriveOnDevice('ann');
    expect(hasLeftDevice('ann')).toBe(true);
    pushEnded(true);
    await leaving;
    sessionStarted('ann', 'TOKEN_REFRESHED');
    expect(await arriveOnDevice('ann')).toBe(false);
    expect(device.get('rooftap.device-person')).toBe('');
    expect(readLocalPref('care.mode')).toBeNull();

    sessionStarted('ann', 'SIGNED_IN');
    expect(hasLeftDevice('ann')).toBe(false);
    await arriveOnDevice('ann');
    expect(device.get('rooftap.device-person')).toBe('ann');
    expect(readLocalPref('care.mode')).toBe('calendar');
  });

  it('stays gone while the next person is here', async () => {
    await arriveOnDevice('ann');
    await leaveDevice();
    sessionStarted('ben', 'SIGNED_IN');
    await arriveOnDevice('ben');
    await arriveOnDevice('ann');
    expect(hasLeftDevice('ann')).toBe(true);
    expect(hasLeftDevice('ben')).toBe(false);
    expect(cachePerson()).toBe('ben');
    expect(device.get('rooftap.device-person')).toBe('ben');
  });

  it('does not come back when they leave while their arrival still cleans up', async () => {
    snapshot('ann');
    let pushEnded = (_had: boolean) => {};
    pushOff.mockReturnValueOnce(new Promise((resolve) => (pushEnded = resolve)));
    const arriving = arriveOnDevice('ben');
    await leaveDevice();
    pushEnded(true);
    expect(await arriving).toBe(false);
    expect(device.get('rooftap.device-person')).toBe('');
  });
});

describe('arriveOnDevice', () => {
  it('cleans up after someone whose session just ended', async () => {
    await arriveOnDevice('ann');
    snapshot('ann');
    restart();
    expect(await arriveOnDevice('ben')).toBe(true);
    expect(pushOff).toHaveBeenCalledExactlyOnceWith(true);
    expect(clearAnswers).toHaveBeenCalledOnce();
    restart();
    expect(await arriveOnDevice('ben')).toBe(false);
  });

  it('knows the last person from the snapshot on a device that has just updated', async () => {
    snapshot('ann');
    expect(await arriveOnDevice('ben')).toBe(true);
    expect(clearAnswers).toHaveBeenCalledOnce();
  });

  it('does nothing for the same person again', async () => {
    snapshot('ann');
    expect(await arriveOnDevice('ann')).toBe(false);
    expect(await arriveOnDevice('ann')).toBe(false);
    expect(pushOff).not.toHaveBeenCalled();
    expect(clearAnswers).not.toHaveBeenCalled();
  });

  it('tries again next time when it could not clean up, and never asks for an endless reload', async () => {
    snapshot('ann');
    pushOff.mockRejectedValueOnce(new Error('offline'));
    setCachePerson('ben');
    expect(await arriveOnDevice('ben')).toBe(false);
    await arriveOnDevice('ben');
    expect(pushOff).toHaveBeenCalledTimes(2);
  });

  it('asks for a new start also when the lists already moved over at the auth event', async () => {
    await arriveOnDevice('ann');
    expect(sessionStarted('ben')).toBe(true);
    pushOff.mockRejectedValueOnce(new Error('offline'));
    expect(await arriveOnDevice('ben')).toBe(true);
    // The second try finishes quietly: the page already started again.
    expect(await arriveOnDevice('ben')).toBe(false);
    expect(pushOff).toHaveBeenCalledTimes(2);
  });

  it('leaves the pushes alone that the new person turned on after a clean-up that failed', async () => {
    snapshot('ann');
    pushOff.mockRejectedValueOnce(new Error('offline'));
    await arriveOnDevice('ben');
    pushIsOn();
    await arriveOnDevice('ben');
    expect(pushOff).toHaveBeenCalledOnce();
    expect(takePushBack('ann')).toBe(false);
  });

  it('starts again once, not for ever, when a late tab left the last person\'s snapshot', async () => {
    await arriveOnDevice('ben');
    snapshot('ann');
    restart();
    expect(await arriveOnDevice('ben')).toBe(true);
    restart();
    expect(await arriveOnDevice('ben')).toBe(false);
  });
});

describe("each person's own choices on the device", () => {
  it('are gone for the next person after a sign-out, also one that could not finish, and back on return', async () => {
    await arriveOnDevice('ann');
    writeLocalPref('sections.hidden', '["costs","recipes"]');
    writeLocalPref('care.mode', 'calendar');
    pushOff.mockRejectedValueOnce(new Error('offline'));
    await leaveDevice();
    restart();
    await arriveOnDevice('kim');
    expect(readLocalPref('sections.hidden')).toBeNull();
    expect(readLocalPref('care.mode')).toBeNull();
    await leaveDevice();
    restart();
    await arriveOnDevice('ann');
    expect(readLocalPref('care.mode')).toBe('calendar');
  });

  it('are swapped the moment another session starts, before a page reads them', async () => {
    await arriveOnDevice('ann');
    writeLocalPref('care.mode', 'calendar');
    sessionStarted('kim');
    expect(readLocalPref('care.mode')).toBeNull();
  });

  it('stay put on a device that has just updated, for the person using it', async () => {
    device.set('homeup-care-mode', 'calendar');
    snapshot('ann');
    await arriveOnDevice('ann');
    expect(readLocalPref('care.mode')).toBe('calendar');
    restart();
    await arriveOnDevice('kim');
    expect(readLocalPref('care.mode')).toBeNull();
  });
});
