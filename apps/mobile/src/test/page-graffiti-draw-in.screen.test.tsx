// Page doodles draw in on a page switch (pick page "Graffiti draws in",
// style C, 2026-12-20): the one doodle layer (PageGraffiti on TabGround)
// fades the old page's doodles out and swipes the new ones in, each in a clip
// window. With motion still (Reduce motion, Remove animations)
// the new page's doodles are simply there and nothing is kept for a fade.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const motion = vi.hoisted(() => ({ reduced: false }));

vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule({ ...stub, useReducedMotion: () => motion.reduced }, { capitalised: 'chain' });
});

const { PageGraffiti, ThemeProvider } = await import('@homeup/ui');

afterEach(cleanup);

const page = (section: string, driftX: number) => (
  <ThemeProvider themeId="pop-day">
    <PageGraffiti sectionId={section} driftX={driftX} />
  </ThemeProvider>
);

const doodleEls = (view: ReturnType<typeof render>) => [...view.container.querySelectorAll('[data-testid="graffiti-doodle"]')];
const doodles = (view: ReturnType<typeof render>) => doodleEls(view).length;

const swiped = (view: ReturnType<typeof render>) =>
  doodleEls(view).filter((el) => (el.getAttribute('style') ?? '').includes('overflow-x: hidden')).length;

describe('page doodles on a page switch', () => {
  it('draw in through clip windows, and not on the first page', () => {
    motion.reduced = false;
    const view = render(page('home', 0));
    expect(doodles(view)).toBeGreaterThan(0);
    expect(swiped(view)).toBe(0);
    view.rerender(page('groceries', 0.3));
    expect(swiped(view)).toBeGreaterThan(0);
  });

  it('just show the new page with motion still', () => {
    motion.reduced = true;
    const view = render(page('home', 0));
    view.rerender(page('groceries', 0.3));
    // Only the new page's doodles: nothing kept back for a fade.
    expect(doodles(view)).toBe(doodles(render(page('groceries', 0.3))));
    expect(swiped(view)).toBe(0);
  });

  it('let the old page go once its fade ends, and keep the swipe on a quick second switch', () => {
    motion.reduced = false;
    const view = render(page('home', 0));
    view.rerender(page('groceries', 0.3));
    view.rerender(page('costs', 0.6));
    // The fade has ended (the stub ends animations at once): only Costs' doodles remain, swiped in.
    const costs = render(page('costs', 0.6));
    expect(doodles(view)).toBe(doodles(costs));
    expect(swiped(view)).toBe(doodles(costs));
  });
});
