// The + sheet's "Add as...": when the household already has an open item with
// that exact name, the sheet opens it instead of adding it twice. A finished
// to-do or an ended cost does not count: that one is history, and the person
// is adding the next. A grocery always counts, because an item bought before
// is added again by opening it.

import { isCostEnded } from './modules/costs/cost-dates';
import type { CostItem, GroceryItem, HouseholdTask } from './types';

const key = (name: string | null | undefined) => (name ?? '').trim().toLowerCase();

export function openTaskNamed(tasks: readonly HouseholdTask[], name: string): HouseholdTask | undefined {
  return tasks.find((t) => !t.deleted && !t.done && key(t.title) === key(name));
}

export function groceryNamed(groceries: readonly GroceryItem[], name: string): GroceryItem | undefined {
  return groceries.find((g) => !g.deleted && key(g.name) === key(name));
}

export function openCostNamed(costs: readonly CostItem[], name: string, today: string): CostItem | undefined {
  return costs.find((c) => !c.deleted && !isCostEnded(c, today) && key(c.name) === key(name));
}
