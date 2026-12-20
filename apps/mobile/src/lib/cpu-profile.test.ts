import { describe, expect, it, vi } from 'vitest';
import { cpuProfileAvailable, cpuProfileFileName, cpuProfileRunning, recordCpuProfile } from './cpu-profile';

vi.mock('react-native', () => ({ NativeModules: {} }));

describe('cpu profile', () => {
  it('is missing on an install without the native profiler', async () => {
    expect(cpuProfileAvailable(undefined)).toBe(false);
    expect(cpuProfileAvailable({})).toBe(true);
    await expect(recordCpuProfile(10, { available: false })).rejects.toThrow('next update');
  });

  it('starts, waits the whole time, then saves to Downloads', async () => {
    const calls: string[] = [];
    const profiler = {
      startProfiling: vi.fn(() => (calls.push('start'), true)),
      stopProfiling: vi.fn(async (save?: boolean) => (calls.push(`stop:${save}`), '/sdcard/Download/x.cpuprofile')),
    };
    const wait = vi.fn(async (ms: number) => void calls.push(`wait:${ms}`));
    await expect(recordCpuProfile(10_000, { available: true, profiler, wait })).resolves.toBe('/sdcard/Download/x.cpuprofile');
    expect(calls).toEqual(['start', 'wait:10000', 'stop:true']);
  });

  it('says so when the profiler does not start', async () => {
    const profiler = { startProfiling: () => false, stopProfiling: vi.fn() };
    await expect(recordCpuProfile(10, { available: true, profiler, wait: async () => {} })).rejects.toThrow('did not start');
    expect(profiler.stopProfiling).not.toHaveBeenCalled();
  });
});

describe('one recording at a time', () => {
  it('hands a second call the running recording', async () => {
    let release = () => {};
    const profiler = { startProfiling: vi.fn(() => true), stopProfiling: vi.fn(async () => '/data/cache/t.cpuprofile') };
    const wait = () => new Promise<void>((r) => (release = r));
    const first = recordCpuProfile(10, { available: true, profiler, wait });
    expect(cpuProfileRunning()).toBe(true);
    const second = recordCpuProfile(10, { available: true, profiler, wait });
    expect(second).toBe(first);
    release();
    await expect(first).resolves.toBe('/data/cache/t.cpuprofile');
    expect(profiler.startProfiling).toHaveBeenCalledTimes(1);
    expect(cpuProfileRunning()).toBe(false);
    expect(cpuProfileFileName('/data/cache/t.cpuprofile')).toBe('t.cpuprofile');
  });
});
