import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportError, setErrorSink } from './report';

afterEach(() => setErrorSink(null));

describe('reportError (HOUP-867)', () => {
  it('writes to the console by default, with the same arguments', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('boom');
    reportError('Saving failed:', err, 42);
    expect(spy).toHaveBeenCalledWith('Saving failed:', err, 42);
    spy.mockRestore();
  });

  it('sends reports to a sink an app sets', () => {
    const seen: unknown[] = [];
    setErrorSink((where, details) => seen.push([where, ...details]));
    reportError('Sync failed', 'x');
    expect(seen).toEqual([['Sync failed', 'x']]);
  });

  it('falls back to the console when the sink throws', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setErrorSink(() => {
      throw new Error('sink broke');
    });
    expect(() => reportError('Load failed')).not.toThrow();
    expect(spy).toHaveBeenCalledWith('Load failed');
    spy.mockRestore();
  });
});
