// The kept aisles follow a change made here, so a list that starts from them
// does not lose a new aisle or bring a deleted one back.
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { keepAnswer, keptAnswer } from '../../data/kept-reads';
import { configureLocalPrefs } from '../../local-prefs';
import type { GroceryCustomAisle } from '../../types';
import { addCustomAisle, deleteCustomAisle } from './custom-aisles';

const aisle = (id: string) => ({ id, group_id: 'g', name: id, color: 'slate', sort_order: 0 }) as unknown as GroceryCustomAisle;
/** A server that adds `added`, and refuses a delete with `error`. */
const client = (added: GroceryCustomAisle | null, error: { message: string } | null = null) =>
  ({
    from: () => ({
      insert: () => ({ select: () => ({ single: async () => ({ data: added, error: null }) }) }),
      delete: () => ({ eq: async () => ({ error }) }),
    }),
  }) as unknown as SupabaseClient;
const names = () => keptAnswer<GroceryCustomAisle[]>('aisles:g')?.map((a) => a.name);

beforeEach(() => {
  const kept = new Map<string, string>();
  configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
});
afterEach(() => configureLocalPrefs(null));

it('keeps a new aisle and drops a deleted one', async () => {
  keepAnswer('aisles:g', [aisle('bulk')]);
  await addCustomAisle(client(aisle('deli')), 'g', { name: 'deli', color: 'slate', sortOrder: 1 });
  expect(names()).toEqual(['bulk', 'deli']);
  await deleteCustomAisle(client(null), aisle('bulk'));
  expect(names()).toEqual(['deli']);
});

it('keeps an aisle that the server did not delete', async () => {
  keepAnswer('aisles:g', [aisle('bulk')]);
  await deleteCustomAisle(client(null, { message: 'no' }), aisle('bulk'));
  expect(names()).toEqual(['bulk']);
});

it('keeps nothing when the aisles were never read here', async () => {
  await addCustomAisle(client(aisle('deli')), 'g', { name: 'deli', color: 'slate', sortOrder: 0 });
  expect(names()).toBeUndefined();
});
