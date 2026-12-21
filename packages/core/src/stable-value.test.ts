import { describe, expect, it } from 'vitest';
import { jsonEqual, keepIfEqual } from './stable-value';

describe('keepIfEqual', () => {
  it('keeps the old object when a fresh parse holds the same data', () => {
    const prev = { id: 'g1', name: 'Home', members: [{ id: 'u1', role: 'owner' }], meta: null };
    const next = JSON.parse(JSON.stringify(prev));
    expect(keepIfEqual(prev, next)).toBe(prev);
  });

  it('takes the new value when anything differs', () => {
    const prev = { id: 'g1', members: [{ id: 'u1' }] };
    expect(keepIfEqual(prev, { id: 'g1', members: [{ id: 'u2' }] })).not.toBe(prev);
    expect(keepIfEqual(prev, { id: 'g1', members: [{ id: 'u1' }, { id: 'u2' }] })).not.toBe(prev);
    expect(keepIfEqual(prev, { id: 'g1' } as typeof prev)).not.toBe(prev);
    expect(keepIfEqual<unknown>(prev, null)).toBeNull();
  });

  it('compares a key that is missing apart from one set to undefined', () => {
    expect(jsonEqual({ a: undefined }, { b: undefined })).toBe(false);
  });

  it('treats a Date or Map as equal only to itself', () => {
    expect(jsonEqual(new Date(0), new Date(0))).toBe(false);
    expect(jsonEqual(new Map(), new Map())).toBe(false);
    expect(jsonEqual([], [])).toBe(true);
    expect(jsonEqual({}, {})).toBe(true);
  });
});
