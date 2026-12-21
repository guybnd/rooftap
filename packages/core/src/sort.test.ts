import { describe, expect, it } from 'vitest';
import { compareCreatedAt, compareIso, compareStrings } from './sort';

describe('compareStrings', () => {
  it('orders plain strings like localeCompare', () => {
    expect(compareStrings('apple', 'banana')).toBeLessThan(0);
    expect(compareStrings('banana', 'apple')).toBeGreaterThan(0);
    expect(compareStrings('apple', 'apple')).toBe(0);
  });

  it('never throws when either or both sides are undefined/null', () => {
    expect(() => compareStrings(undefined, 'a')).not.toThrow();
    expect(() => compareStrings('a', undefined)).not.toThrow();
    expect(() => compareStrings(null, null)).not.toThrow();
    expect(() => compareStrings(undefined, undefined)).not.toThrow();
  });

  it('sorts missing values before non-empty strings', () => {
    expect(compareStrings(undefined, 'a')).toBeLessThan(0);
    expect(compareStrings('a', null)).toBeGreaterThan(0);
    expect(compareStrings(undefined, null)).toBe(0);
  });

  it('is safe as an Array.sort comparator over sparse rows', () => {
    const rows = [{ title: 'b' }, { title: undefined }, { title: 'a' }] as Array<{ title?: string }>;
    const sorted = [...rows].sort((a, b) => compareStrings(a.title, b.title));
    expect(sorted.map((r) => r.title)).toEqual([undefined, 'a', 'b']);
  });
});

describe('compareCreatedAt', () => {
  it('orders stamped rows oldest first', () => {
    expect(compareCreatedAt('2026-01-01', '2026-02-01')).toBeLessThan(0);
    expect(compareCreatedAt('2026-02-01', '2026-01-01')).toBeGreaterThan(0);
  });

  it('puts a row the server has not stamped yet (null) last, as the newest', () => {
    const rows = [{ created_at: null }, { created_at: '2026-02-01' }, { created_at: '2026-01-01' }] as Array<{ created_at: string | null }>;
    const sorted = [...rows].sort((a, b) => compareCreatedAt(a.created_at, b.created_at));
    expect(sorted.map((r) => r.created_at)).toEqual(['2026-01-01', '2026-02-01', null]);
    expect(compareCreatedAt(null, undefined)).toBe(0);
  });
});

describe('compareIso', () => {
  // Calendar days as the app keeps them, with the '9999-99-99' "undated last"
  // sentinel, timestamps that start with a day and odd shapes that could slip
  // in; and clock times, with a single-digit hour. Each list is one field's
  // values: a day is never compared with a time.
  const days = [
    '', '2026-12-20', '2026-12-21', '2026-12-02', '2026-02-28', '2025-12-31', '2027-01-01', '9999-99-99',
    '2026-12-20T00:00:00Z', '2026-12-20T09:05:00+00:00', '2026-12-20T10:00:00.123Z', '2026-12-20 10:00:00+00',
    '2026-12-2', '2026',
  ];
  const times = ['', '00:00', '09:00', '9:30', '9:05', '10:00', '10:00:00', '12:30:15', '23:59', '23:59:59'];
  const sign = (n: number) => (n < 0 ? -1 : n > 0 ? 1 : 0);

  it.each([
    ['days', days],
    ['times', times],
  ])('orders %s exactly as localeCompare does, pair by pair', (_name, values) => {
    for (const a of values) for (const b of values) expect([a, b, sign(compareIso(a, b))]).toEqual([a, b, sign(a.localeCompare(b))]);
  });

  it.each([
    ['days', days],
    ['times', times],
  ])('sorts mixed %s to the same order as localeCompare', (_name, values) => {
    const shuffled = [...values].reverse();
    expect([...shuffled].sort(compareIso)).toEqual([...shuffled].sort((a, b) => a.localeCompare(b)));
  });

  it('treats null and undefined as empty, first, like compareStrings', () => {
    expect(compareIso(null, '2026-12-20')).toBe(-1);
    expect(compareIso('2026-12-20', undefined)).toBe(1);
    expect(compareIso(null, undefined)).toBe(0);
    expect(sign(compareIso(null, '09:00'))).toBe(sign(compareStrings(null, '09:00')));
  });

  it('is not for full timestamps: the two orders differ at the same second', () => {
    // Why compareCreatedAt and other timestamp sorts keep localeCompare.
    const a = '2026-12-20T00:00:00.000Z';
    const b = '2026-12-20T00:00:00+00:00';
    expect(sign(compareIso(a, b))).not.toBe(sign(a.localeCompare(b)));
  });
});
