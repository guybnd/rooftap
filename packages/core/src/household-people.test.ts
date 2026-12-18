import { describe, expect, it } from 'vitest';
import { findMember, firstName, householdPeopleLine } from './household-people';

describe('householdPeopleLine', () => {
  it('names a household of one', () => expect(householdPeopleLine([])).toBe('Just you'));
  it('joins two', () => expect(householdPeopleLine(['Sam'])).toBe('You and Sam'));
  it('joins three', () => expect(householdPeopleLine(['Sam', 'Mia'])).toBe('You, Sam and Mia'));
  it('folds the rest', () => expect(householdPeopleLine(['Sam', 'Mia', 'Jo', 'Al'])).toBe('You, Sam and 3 others'));
});

describe('firstName', () => {
  it('takes the first word', () => expect(firstName('Sam Lee')).toBe('Sam'));
  it('falls back to the email', () => expect(firstName(null, 'mia@x.com')).toBe('mia'));
  it('says Someone with nothing', () => expect(firstName(null)).toBe('Someone'));
});

describe('findMember', () => {
  const names = new Map([
    ['u-tegan', 'Tegan'],
    ['u-guy', 'Guy'],
    ['u-kitchen', 'kitchen'],
  ]);
  it('finds a name in any case', () => {
    expect(findMember(names, 'guy')).toEqual({ id: 'u-guy' });
    expect(findMember(names, 'GUY')).toEqual({ id: 'u-guy' });
    expect(findMember(names, 'Kitchen')).toEqual({ id: 'u-kitchen' });
  });
  it('reads an @ tag and a full name', () => {
    expect(findMember(names, '@Tegan')).toEqual({ id: 'u-tegan' });
    expect(findMember(names, 'Guy Banda')).toEqual({ id: 'u-guy' });
  });
  it('keeps a member id', () => expect(findMember(names, 'u-guy')).toEqual({ id: 'u-guy' }));
  it('reads me as the person asking', () => expect(findMember(names, 'me', 'u-tegan')).toEqual({ id: 'u-tegan' }));
  it('refuses an unknown name and lists who can be named', () =>
    expect(findMember(names, 'Dev')).toEqual({ error: 'No household member is called "Dev". The household members are Tegan, Guy, kitchen.' }));
  it('never matches an empty name', () => {
    const joining = new Map([['u-new', ''], ['u-guy', 'Guy']]);
    expect('error' in findMember(joining, '@')).toBe(true);
    expect('error' in findMember(joining, ' ')).toBe(true);
    expect(findMember(joining, 'u-new')).toEqual({ id: 'u-new' });
  });
  it('refuses a shared name', () => {
    const twins = new Map([['a', 'Sam'], ['b', 'sam']]);
    expect('error' in findMember(twins, 'Sam')).toBe(true);
  });
});
