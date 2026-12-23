import { describe, expect, it } from 'vitest';
import { writeFailureText, type WriteFailure } from './write-failures';

const refused = (collection: string, id = 'a'): WriteFailure => ({ collection, id, message: 'violates row-level security policy', at: 0 });

describe('writeFailureText', () => {
  it('names the tile the change was made in', () => {
    expect(writeFailureText([refused('household_tasks')])).toBe("A change in Tasks & Reminders couldn't be saved. Others can't see it.");
  });
  it('names no tile for a table it does not know', () => {
    expect(writeFailureText([refused('no_such_table')])).toBe("A change couldn't be saved. Others can't see it.");
  });
  it('counts more than one', () => {
    expect(writeFailureText([refused('household_tasks'), refused('places', 'b')])).toBe("2 changes couldn't be saved. Others can't see them.");
  });
  it('is silent with nothing refused', () => {
    expect(writeFailureText([])).toBeNull();
  });
});
