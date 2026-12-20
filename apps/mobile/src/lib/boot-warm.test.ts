import { describe, expect, it, vi } from 'vitest';

const gate = vi.hoisted(() => ({ answer: undefined as undefined | Promise<{ server: object | null; signedIn: boolean }> }));
const reported = vi.hoisted(() => [] as unknown[]);
vi.mock('./boot-gate', () => ({ peekBootGate: () => gate.answer }));
vi.mock('@homeup/core', () => ({ reportError: (...args: unknown[]) => void reported.push(args) }));

describe('warmHomeCode', () => {
  it("loads Home's code once, after the current frame, and keeps a load error to itself", async () => {
    vi.useFakeTimers();
    const { warmHomeCode } = await import('./boot-warm');
    const load = vi.fn(() => {
      throw new Error('boom');
    });
    warmHomeCode(load);
    expect(load).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(reported).toHaveLength(1);
    warmHomeCode(load);
    vi.advanceTimersByTime(0);
    expect(load).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('can be cancelled before it runs', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    const { warmHomeCode } = await import('./boot-warm');
    const load = vi.fn();
    const cancel = warmHomeCode(load);
    cancel();
    vi.advanceTimersByTime(10);
    expect(load).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('warms only a start the boot gate sends to Home', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    const { warmHomeWhenSignedIn } = await import('./boot-warm');
    gate.answer = Promise.resolve({ server: {}, signedIn: false });
    warmHomeWhenSignedIn();
    await vi.advanceTimersByTimeAsync(10);
    gate.answer = undefined;
    warmHomeWhenSignedIn();
    await vi.advanceTimersByTimeAsync(10);
    // Neither start loaded Home: a later warm-up with a test loader still runs.
    const { warmHomeCode } = await import('./boot-warm');
    const load = vi.fn();
    warmHomeCode(load);
    vi.advanceTimersByTime(0);
    expect(load).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
