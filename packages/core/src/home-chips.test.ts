import { describe, expect, it } from 'vitest';
import { homeChipBills, homeChipBudget, homeChipGroceries } from './home-chips';

const now = new Date(2026, 11, 11, 9, 0);
const bill = (label: string, days: number, amount: number, discountEnding = false) => ({ key: label, label, days, amount, discountEnding });

describe('home chips (round 4 tiles A2)', () => {
  it('bills: the next by name, the one after with amount and day', () => {
    const lines = homeChipBills([bill('Gym', 0, 1500), bill('Rent', 8, 456300)], now);
    expect(`${lines?.value} ${lines?.valueEnd}`).toBe('Gym today');
    expect(lines?.sub).toMatch(/^Rent \$4,563 on Sat 19$/);
  });
  it('bills: one bill shows its amount under it, none shows no chip', () => {
    expect(homeChipBills([bill('Gym', 1, 1500)], now)).toEqual({ value: 'Gym', valueEnd: 'tomorrow', sub: '$15' });
    expect(homeChipBills([], now)).toBeNull();
  });
  it('bills: a long name keeps the value line and its day leads the second line', () => {
    expect(homeChipBills([bill('Jazz at the Forum', 1, 5600)], now)).toEqual({ value: 'Jazz at the Forum', sub: 'Tomorrow, $56' });
  });
  it('groceries: the count, then the names', () => {
    expect(homeChipGroceries(['Capers', 'corn nuggets', 'hard cheese'])).toEqual({ value: '3 to buy', sub: 'Capers, corn nuggets, hard cheese' });
    expect(homeChipGroceries([])).toBeNull();
  });
  it('budget: spent, then the goal', () => {
    expect(homeChipBudget(240600, 900000)).toEqual({ value: '$2,406', sub: 'of $9,000 goal' });
  });
});
