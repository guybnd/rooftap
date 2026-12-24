// Every tab page with a full list of rows, as a lived-in household has it:
// the pages the screen budgets (screen-budget.screen.test.tsx) and the look
// probe (look-probe.screen.test.tsx) draw. A new tab page is added here once.
import type * as React from 'react';
import { act } from '@testing-library/react';
import type { Tables } from './fake-supabase';
import { ME, OTHER } from './screen-state';
import { row } from './rows';

/** The clock both tests set, inside the rows' dates. */
export const TODAY = '2026-11-10';
/** Rows in each page's main list: more than a screen, as a lived-in household has. */
const ROWS = 30;

export const EVERY_MODULE = [
  'household', 'calendar', 'checklists', 'documents', 'groceries', 'recipes', 'meals', 'costs', 'setup',
  'search', 'shopper', 'rewards', 'occasions', 'bins', 'home-care', 'money-insights', 'assistant',
];

const day = (i: number) => `2026-11-${String(10 + (i % 15)).padStart(2, '0')}`;
const many = (table: string, make: (i: number) => Record<string, unknown>): Tables => ({
  [table]: Array.from({ length: ROWS }, (_, i) => row(table, { id: `${table}-${i}`, ...make(i) })),
});

export interface TabPage {
  screen: string;
  load: () => Promise<{ default: React.ComponentType }>;
  tables: Tables;
}

export const TAB_PAGES: readonly TabPage[] = [
  {
    screen: 'home',
    load: () => import('../app/(tabs)/home/index'),
    tables: many('household_tasks', (i) => ({ title: `Chore ${i}`, due_date: day(i), assigned_to: i % 2 ? ME : OTHER, done: false })),
  },
  {
    screen: 'tasks',
    load: () => import('../app/(tabs)/tasks/index'),
    tables: many('household_tasks', (i) => ({ title: `Chore ${i}`, due_date: day(i), assigned_to: i % 2 ? ME : OTHER, done: false })),
  },
  {
    screen: 'groceries',
    load: () => import('../app/(tabs)/groceries/index'),
    tables: many('grocery_items', (i) => ({ name: `Item ${i}`, status: i % 4 ? 'needed' : 'have', aisle: ['Dairy', 'Produce', 'Bakery'][i % 3], quantity: 1 })),
  },
  {
    screen: 'calendar',
    load: () => import('../app/(tabs)/calendar/index'),
    tables: many('events', (i) => ({
      title: `Event ${i}`,
      category: 'appointment',
      starts_at: `${day(i)}T${String(8 + (i % 10)).padStart(2, '0')}:00:00`,
      ends_at: `${day(i)}T${String(9 + (i % 10)).padStart(2, '0')}:00:00`,
      assigned_to: ME,
      created_by: ME,
    })),
  },
  {
    screen: 'costs',
    load: () => import('../app/(tabs)/costs/index'),
    tables: many('cost_items', (i) => ({
      name: `Line ${i}`,
      amount: 1000 + i * 100,
      cadence: 'monthly',
      category: ['rent', 'utilities', 'internet', 'insurance', 'subscription', 'transport'][i % 6],
      created_by: ME,
      start_date: '2026-01-01',
      price_changes: [],
      sort_order: i,
    })),
  },
  {
    screen: 'documents',
    load: () => import('../app/(tabs)/documents/index'),
    tables: many('documents', (i) => ({ title: `Doc ${i}`, filename: `doc-${i}.pdf`, doc_type: 'other', source: 'upload', storage_path: `g/doc-${i}.pdf`, uploaded_by: ME, mime_type: 'application/pdf', pinned_at: null })),
  },
  {
    screen: 'recipes',
    load: () => import('../app/(tabs)/recipes/index'),
    tables: many('recipes', (i) => ({ title: `Recipe ${i}`, servings: 4, created_by: ME })),
  },
  {
    screen: 'checklists',
    load: () => import('../app/(tabs)/checklists/index'),
    tables: many('checklists', (i) => ({ title: `List ${i}`, type: 'packing', created_by: ME })),
  },
  {
    screen: 'occasions',
    load: () => import('../app/(tabs)/occasions/index'),
    tables: many('occasions', (i) => ({ title: `Birthday ${i}`, kind: 'birthday', date: day(i), person_id: OTHER, repeats: true, created_by: ME })),
  },
  {
    screen: 'rewards',
    load: () => import('../app/(tabs)/rewards/index'),
    tables: many('loyalty_cards', (i) => ({ name: `Card ${i}`, number: `1234 ${i}`, format: 'code128', created_by: ME })),
  },
  {
    screen: 'setup',
    load: () => import('../app/(tabs)/setup/index'),
    tables: many('setup_items', (i) => ({ name: `Thing ${i}`, status: 'needed', priority: 'high', room: ['Bedroom', 'Kitchen'][i % 2], created_by: ME, assigned_to: ME })),
  },
  {
    screen: 'shopper',
    load: () => import('../app/(tabs)/shopper/index'),
    tables: many('shopper_wants', (i) => ({ title: `Want ${i}`, status: 'watching', target_cents: 1000 * i, created_by: ME })),
  },
  {
    screen: 'bins',
    load: () => import('../app/(tabs)/bins/index'),
    tables: many('bin_streams', (i) => ({ name: `Bin ${i}`, lid: 'yellow', weekday: i % 7, every_weeks: 1 + (i % 2), anchor_date: '2026-11-04', created_by: ME })),
  },
];

/** Lets stepped drawing (draw in steps, first-visit sweeps) and late loads finish. */
// Each tick in its own act, so an update commits on its own whenever it lands, not batched with
// whatever else landed in the same act (a commit count that hangs on timing would be flaky).
export async function settle() {
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
  }
}
