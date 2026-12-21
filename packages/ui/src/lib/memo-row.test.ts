import { describe, expect, it } from 'vitest';
import { sameShallow, takesStandIn } from './memo-row';

describe('sameShallow', () => {
  it('compares a Map, Set or Date by identity, not by its (empty) keys', () => {
    expect(sameShallow(new Set(['a']), new Set(['b']))).toBe(false);
    expect(sameShallow(new Map([['a', 1]]), new Map())).toBe(false);
    expect(sameShallow(new Date(1), new Date(2))).toBe(false);
    const s = new Set(['a']);
    expect(sameShallow(s, s)).toBe(true);
    expect(sameShallow({ staples: new Set(['a']) }, { staples: new Set(['b']) })).toBe(false);
  });

  const task = { id: 't1' };
  it('treats an item rebuilt around the same task as the same', () => {
    expect(sameShallow({ id: 'a', task, who: ['u1'] }, { id: 'a', task, who: ['u1'] })).toBe(true);
  });
  it('sees a changed task', () => {
    expect(sameShallow({ id: 'a', task }, { id: 'a', task: { id: 't1' } })).toBe(false);
  });
  it('sees an added key', () => {
    expect(sameShallow({ id: 'a' }, { id: 'a', done: true })).toBe(false);
  });
  it('compares arrays one level down', () => {
    expect(sameShallow([task], [task])).toBe(true);
    expect(sameShallow([task], [{ id: 't1' }])).toBe(false);
  });
  it('compares primitives by value', () => {
    expect(sameShallow(1, 1)).toBe(true);
    expect(sameShallow('a', 'b')).toBe(false);
    expect(sameShallow(null, undefined)).toBe(false);
  });
});

describe('takesStandIn', () => {
  it('gives callbacks a stand-in', () => {
    expect(takesStandIn('onPress')).toBe(true);
    expect(takesStandIn('save')).toBe(true);
  });
  it('passes what runs during render as it is', () => {
    expect(takesStandIn('children')).toBe(false);
    expect(takesStandIn('renderLeading')).toBe(false);
    expect(takesStandIn('Icon')).toBe(false);
  });
});
