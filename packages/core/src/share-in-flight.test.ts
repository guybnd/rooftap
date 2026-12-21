import { describe, expect, it, vi } from 'vitest';
import { shareInFlight } from './share-in-flight';

describe('shareInFlight', () => {
  it('gives callers that ask at once one request, and asks again once it settled', async () => {
    let n = 0;
    const read = vi.fn(async () => ++n);
    const shared = shareInFlight(read);
    const [a, b] = await Promise.all([shared(), shared()]);
    expect(read).toHaveBeenCalledTimes(1);
    expect([a, b]).toEqual([1, 1]);
    expect(await shared()).toBe(2);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('lets a failure reach every caller and does not keep it', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('ok');
    const shared = shareInFlight(read);
    const results = await Promise.allSettled([shared(), shared()]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(await shared()).toBe('ok');
  });
});

describe('shareInFlight fresh', () => {
  it('starts a new request while one is out, and later callers share the fresh one', async () => {
    const resolvers: Array<(v: number) => void> = [];
    const read = vi.fn(() => new Promise<number>((resolve) => resolvers.push(resolve)));
    const shared = shareInFlight(read);
    const stale = shared();
    const fresh = shared.fresh();
    const joiner = shared();
    expect(read).toHaveBeenCalledTimes(2);
    resolvers[0](1);
    resolvers[1](2);
    expect(await stale).toBe(1);
    expect(await fresh).toBe(2);
    expect(await joiner).toBe(2);
    // Once both settled the next call asks again.
    void shared();
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('keeps sharing the fresh request when the older one settles first', async () => {
    const resolvers: Array<(v: number) => void> = [];
    const read = vi.fn(() => new Promise<number>((resolve) => resolvers.push(resolve)));
    const shared = shareInFlight(read);
    const stale = shared();
    const fresh = shared.fresh();
    resolvers[0](1);
    await stale;
    const joiner = shared();
    expect(read).toHaveBeenCalledTimes(2);
    resolvers[1](2);
    expect(await fresh).toBe(2);
    expect(await joiner).toBe(2);
  });
});
