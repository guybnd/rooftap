import { describe, expect, it } from 'vitest';
import { sameShallow } from './memo-row';

describe('sameShallow', () => {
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
