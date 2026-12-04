import { describe, expect, it } from 'vitest';
import { threadWindowStart } from './use-thread-window';

describe('threadWindowStart', () => {
  it('shows the latest messages', () => {
    expect(threadWindowStart(40, 16, null)).toBe(24);
    expect(threadWindowStart(10, 16, null)).toBe(0);
  });
  it('opens a helper chat on its brief, with older messages behind Show earlier', () => {
    expect(threadWindowStart(40, 16, 40)).toBe(40);
    expect(threadWindowStart(3, 16, 3)).toBe(3);
    expect(threadWindowStart(40, 16, 20)).toBe(20);
  });
  it('shows older messages before the brief once asked', () => {
    expect(threadWindowStart(40, 48, 40)).toBe(8);
    expect(threadWindowStart(10, 48, 10)).toBe(0);
  });
});
