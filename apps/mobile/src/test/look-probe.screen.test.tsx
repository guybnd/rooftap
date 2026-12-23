// The look probe (HOUP-1066): a new hard-sticker theme is one table of
// colours (core pop-look.ts), so no screen or shared part may hold a colour of
// today's table by hand. This swaps both tables for loud test colours before
// anything loads, draws every tab page, and fails on any colour of the real
// table still on the page. If it fails, read the colour from the theme's look
// (`useThemeMaterial().look`, or `usePopPage().look` and its tints).
import * as React from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PopLook } from '@homeup/core';
import { renderScreen } from './render-screen';
import { EVERY_MODULE, TAB_PAGES, TODAY, settle } from './tab-pages';

const real = vi.hoisted(() => ({ looks: {} as Record<string, PopLook> }));

vi.mock('../../../../packages/core/src/pop-look', async (original) => {
  const mod = await original<typeof import('@homeup/core')>();
  const { loudCopy } = await import('../../../../packages/core/src/test/probe-look');
  real.looks = mod.POP_LOOKS;
  return { ...mod, POP_LOOKS: loudCopy(mod.POP_LOOKS) };
});
// The named fills (a person, an event's category) and the logo share colours with today's looks, so they go loud too.
vi.mock('../../../../packages/core/src/pop-palette', async (original) => (await import('../../../../packages/core/src/test/probe-look')).loudCopy(await original()));
vi.mock('../../../../packages/core/src/brand-mark', async (original) => (await import('../../../../packages/core/src/test/probe-look')).loudCopy(await original()));

const { ThemeProvider } = await import('@homeup/ui');
const { POP_PAGES, popPage, popTile, popTints } = await import('@homeup/core');
const { leakedColours } = await import('../../../../packages/core/src/test/probe-look');

/** By day a page wears its own colours, their tints and its tile (core POP_PAGES), whatever the look. */
const DAY_PAGES = (Object.keys(POP_PAGES) as (keyof typeof POP_PAGES)[]).flatMap((hue) => [...Object.values(POP_PAGES[hue]), ...Object.values(popTints(popPage(hue))), ...Object.values(popTile(hue))]);
const PAGE_COLOURS = { day: DAY_PAGES, night: [] as string[] };

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T10:00:00`) });
});
afterAll(() => {
  vi.useRealTimers();
});

/** Everything the page paints with: inline styles and svg colours, then the rules react-native-web wrote for it. */
function paint(): string {
  const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].map((r) => r.cssText));
  return `${document.body.innerHTML}\n${rules.join('\n')}`;
}

describe.each([['pop-day', 'day'], ['pop-night', 'night']] as const)('%s wears its look and nothing else', (themeId, lookId) => {
  it.each(TAB_PAGES)('$screen', async (page) => {
    const { default: Screen } = await page.load();
    const Themed = () => (
      <ThemeProvider themeId={themeId}>
        <Screen />
      </ThemeProvider>
    );
    const r = await renderScreen(Themed, { tables: page.tables, modules: EVERY_MODULE });
    try {
      await settle();
      expect(leakedColours(real.looks[lookId], paint(), PAGE_COLOURS[lookId])).toEqual([]);
    } finally {
      r.unmount();
    }
  });
});
