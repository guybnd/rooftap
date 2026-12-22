// Screen budgets (HOUP-1028, speed rule 1). Every phone tab
// page has a budget for what it costs once it is on screen:
// - views: the native views it draws with a full list of rows (here, the host
//   elements react-native-web draws in their place; svg and icons are stubs,
//   so the number is lower than the phone's, but it grows with the phone's);
// - redraws after mount: the commits of the page after its first one, while
//   its rows load and it settles (a page that redraws all of itself when a
//   count or a brief lands drew twice for nothing: HOUP-967).
// - touch layers at rest (HOUP-1031, rule 4): a swipe tray, press shadow or
//   hidden card mounted while nobody touches the page (useTouchLayer in
//   @homeup/ui). The rule is none; the budget holds the few left on purpose.
// Pages are drawn in Pop, the app's day look.
// Hooks per list row have their own budget in swipe-row-hooks.screen.test.tsx.
//
// The budgets are what each page cost when the rule arrived (2026-12-21).
// They only shrink (scripts/guard-baseline.mjs): a page over its budget fails,
// one under it warns to lower the number. Trim to fit; never raise a budget
// for a feature. After a trim, lower the entry to the new number.
import * as React from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';
import type { Tables } from './fake-supabase';
import { renderScreen } from './render-screen';
import { ME, OTHER } from './screen-state';
import { row } from './rows';
import { SCREEN_BUDGETS } from './screen-budget-baseline';

// Pop, the app's day look: its rows are stickers, the heaviest of the looks.
const { ThemeProvider, touchLayersByName, touchLayersMounted } = await import('@homeup/ui');

const TODAY = '2026-11-10';
/** Rows in each page's main list: more than a screen, as a lived-in household has. */
const ROWS = 30;

const EVERY_MODULE = [
  'household', 'calendar', 'checklists', 'documents', 'groceries', 'recipes', 'meals', 'costs', 'setup',
  'search', 'shopper', 'rewards', 'occasions', 'bins', 'home-care', 'money-insights', 'assistant',
];

const day = (i: number) => `2026-11-${String(10 + (i % 15)).padStart(2, '0')}`;
const many = (table: string, make: (i: number) => Record<string, unknown>): Tables => ({
  [table]: Array.from({ length: ROWS }, (_, i) => row(table, { id: `${table}-${i}`, ...make(i) })),
});

interface Page {
  screen: string;
  load: () => Promise<{ default: React.ComponentType }>;
  tables: Tables;
}

const PAGES: Page[] = [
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
    tables: many('documents', (i) => ({ title: `Doc ${i}`, filename: `doc-${i}.pdf`, doc_type: 'other', source: 'upload', storage_path: `g/doc-${i}.pdf`, uploaded_by: ME, mime_type: 'application/pdf' })),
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

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T10:00:00`) });
});
afterAll(() => {
  vi.useRealTimers();
});

/** Lets stepped drawing (draw in steps, first-visit sweeps) and late loads finish. */
// Each tick in its own act, so an update commits on its own whenever it lands, not batched with
// whatever else landed in the same act (a commit count that hangs on timing would be flaky).
async function settle() {
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
  }
}

/** What one page costs once it has settled. */
async function measure(page: Page): Promise<{ views: number; redraws: number; layers: number; layerNames: string }> {
  const { default: Screen } = await page.load();
  // The page's code is loaded and transformed first, so the measured render pays only for drawing.
  // (Its stores load again: renderScreen gives each render a new household.)
  const warm = await renderScreen(Screen, { tables: page.tables, modules: EVERY_MODULE });
  await settle();
  warm.unmount();
  let commits = 0;
  const onRender = () => {
    commits++;
  };
  function Measured() {
    return (
      <ThemeProvider themeId="pop-day">
        <React.Profiler id={page.screen} onRender={onRender}>
          <Screen />
        </React.Profiler>
      </ThemeProvider>
    );
  }
  // Counted on the whole document, so a part drawn in a portal on the body counts too.
  const before = document.body.querySelectorAll('*').length;
  const r = await renderScreen(Measured, { tables: page.tables, modules: EVERY_MODULE });
  try {
    await settle();
    const views = document.body.querySelectorAll('*').length - before;
    const layers = touchLayersMounted();
    const layerNames = JSON.stringify(touchLayersByName());
    return { views, redraws: Math.max(0, commits - 1), layers, layerNames };
  } finally {
    // Unmounted even when the page throws, so its layers never count on the next page.
    r.unmount();
  }
}

const FIX = 'Trim the page (the speed rules): fewer views, no redraw of the whole page when one part changes. Never raise a budget for a feature.';

/** One page's entry of a budget, so each page is checked in its own test, whatever runs. */
const only = (budget: Record<string, number>, key: string) => (key in budget ? { [key]: budget[key] } : {});

describe('screen budgets', () => {
  it.each(PAGES)('$screen stays within its budget', async (page) => {
    const m = await measure(page);
    if (process.env.SCREEN_BUDGET_PRINT) console.log(`BUDGET ${page.screen} views=${m.views} redraws=${m.redraws} layers=${m.layers} ${m.layerNames}`);
    checkBaseline({
      name: `screen-budget touch layers at rest (${m.layerNames})`,
      counts: { [page.screen]: m.layers },
      baseline: only(SCREEN_BUDGETS.touchLayers, page.screen),
      fix: 'Mount the layer when a finger lands and drop it when it lifts (speed rule 4).',
    });
    checkBaseline({ name: 'screen-budget views', counts: { [page.screen]: m.views }, baseline: only(SCREEN_BUDGETS.views, page.screen), fix: FIX });
    checkBaseline({ name: 'screen-budget redraws after mount', counts: { [page.screen]: m.redraws }, baseline: only(SCREEN_BUDGETS.redraws, page.screen), fix: FIX });
  });

  it('has a budget for every page it measures, and measures every page with a budget', () => {
    const pages = PAGES.map((p) => p.screen).sort();
    expect(Object.keys(SCREEN_BUDGETS.views).sort()).toEqual(pages);
    expect(Object.keys(SCREEN_BUDGETS.redraws).sort()).toEqual(pages);
  });
});
