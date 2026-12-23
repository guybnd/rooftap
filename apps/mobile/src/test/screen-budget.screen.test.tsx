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
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';
import { renderScreen } from './render-screen';
import { EVERY_MODULE, TAB_PAGES as PAGES, TODAY, settle, type TabPage } from './tab-pages';
import { SCREEN_BUDGETS } from './screen-budget-baseline';

// Pop, the app's day look: its rows are stickers, the heaviest of the looks.
const { ThemeProvider, touchLayersByName, touchLayersMounted } = await import('@homeup/ui');

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T10:00:00`) });
});
afterAll(() => {
  vi.useRealTimers();
});

/** What one page costs once it has settled. */
async function measure(page: TabPage): Promise<{ views: number; redraws: number; layers: number; layerNames: string }> {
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
