import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' }, Dimensions: { get: vi.fn(), addEventListener: vi.fn() } }));
vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));

import { orientationLockFor } from './phone-portrait-lock';

describe('orientationLockFor', () => {
  it('locks phones to portrait either way up', () => {
    expect(orientationLockFor(411, 914)).toBe(3);
    expect(orientationLockFor(914, 411)).toBe(3);
  });
  it('leaves tablets and open foldables free', () => {
    expect(orientationLockFor(800, 1280)).toBe(0);
    expect(orientationLockFor(1280, 800)).toBe(0);
    expect(orientationLockFor(600, 900)).toBe(0);
  });
});
