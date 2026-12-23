// Signing out of a shared browser or phone, and arriving on one (HOUP-1086).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_SNAPSHOT_KEY, resetCachePersonForTests, setCachePerson } from './cache-person';
import { LEAVE_LIMIT_MS, arriveOnDevice, configureDevicePerson, leaveDevice, pushIsOn, sessionStarted, takePushBack } from './device-person';
import { configureStoreEnvironment } from './store-environment';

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
