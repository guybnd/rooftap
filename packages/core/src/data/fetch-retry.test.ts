import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FETCH_RETRY_DELAYS_MS, createFetchRetry } from './fetch-retry';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const quiet = FETCH_RETRY_DELAYS_MS.length;
const longest = Math.max(...FETCH_RETRY_DELAYS_MS);

describe('createFetchRetry', () => {
  it('tries again quietly a few times, then says it gave up', () => {
    const run = vi.fn();
    const retry = createFetchRetry();
    retry.use(run);
    for (let i = 1; i <= quiet; i += 1) {
      expect(retry.failed()).toBe(true);
      vi.advanceTimersByTime(longest);
      expect(run).toHaveBeenCalledTimes(i);
    }
    expect(retry.failed()).toBe(false);
    vi.advanceTimersByTime(longest * 10);
    expect(run).toHaveBeenCalledTimes(quiet);
  });

  it('keeps trying at its own pace when the app has no error to show', () => {
    const run = vi.fn();
    const retry = createFetchRetry({ after: 30_000 });
    retry.use(run);
    for (let i = 1; i <= quiet + 3; i += 1) {
      expect(retry.failed()).toBe(true);
      vi.advanceTimersByTime(30_000);
      expect(run).toHaveBeenCalledTimes(i);
    }
  });

  it('skips a try that is not due, and still counts as trying', () => {
    const run = vi.fn();
    let onShow = false;
    const retry = createFetchRetry({ due: () => onShow });
    retry.use(run);
    expect(retry.failed()).toBe(true);
    vi.advanceTimersByTime(longest);
    expect(run).not.toHaveBeenCalled();
    onShow = true;
    retry.failed();
    vi.advanceTimersByTime(longest);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('forgets a waiting try and the failures once a fetch worked', () => {
    const run = vi.fn();
    const retry = createFetchRetry();
    retry.use(run);
    retry.failed();
    retry.reset();
    vi.advanceTimersByTime(longest);
    expect(run).not.toHaveBeenCalled();
    for (let i = 0; i < quiet; i += 1) expect(retry.failed()).toBe(true);
  });
});
