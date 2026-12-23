import { describe, expect, it } from 'vitest';
import { groceryNamed, openCostNamed, openTaskNamed } from './capture-match';
import type { CostItem, GroceryItem, HouseholdTask } from './types';

const task = (over: Partial<HouseholdTask>) => ({ id: 't', title: 'Descale kettle', done: false, deleted: false, ...over }) as HouseholdTask;
const cost = (over: Partial<CostItem>) => ({ id: 'c', name: 'Internet', archived: false, end_date: null, deleted: false, ...over }) as CostItem;

describe('the item "Add as..." opens instead of adding a second one', () => {
  it('an open to-do with that name, whatever its case', () => {
    expect(openTaskNamed([task({})], ' descale KETTLE ')?.id).toBe('t');
  });

  it('never a finished or deleted to-do', () => {
    expect(openTaskNamed([task({ done: true }), task({ deleted: true })], 'Descale kettle')).toBeUndefined();
    expect(openTaskNamed([task({ id: 'old', done: true }), task({ id: 'new' })], 'Descale kettle')?.id).toBe('new');
  });

  it('never a cost that is over', () => {
    const today = '2026-12-23';
    expect(openCostNamed([cost({ archived: true }), cost({ end_date: '2026-12-22' })], 'Internet', today)).toBeUndefined();
    expect(openCostNamed([cost({ end_date: today })], 'Internet', today)?.id).toBe('c');
  });

  it('a grocery bought before: opening it is how it goes back on the list', () => {
    expect(groceryNamed([{ id: 'g', name: 'Milk', status: 'have', deleted: false } as GroceryItem], 'milk')?.id).toBe('g');
  });
});
