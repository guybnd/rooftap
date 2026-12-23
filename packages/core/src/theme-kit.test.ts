import { describe, expect, it } from 'vitest';
import { THEME_IDS } from './theme-colors';
import { GRAPHITE_DONE, GRAPHITE_MOTION, GRAPHITE_PAGE, GRAPHITE_FILLS, GRAPHITE_GROUND_LIGHT, GRAPHITE_GROUP, GRAPHITE_SHADOWS } from './graphite-theme';
import { POP_DROPS } from './pop-sticker';
import { POP_LOOKS } from './pop-look';
import { isPopTheme } from './theme-preference';
import { SOFT_DROPS, softDropCssVars, softDropShadow, themeKit, themeLookScheme } from './theme-kit';

describe('themeKit', () => {
  it('gives Pop hard stickers and the sink press, Graphite soft stickers, the lean press and the edge light', () => {
    expect(themeKit('pop-day')).toMatchObject({ sticker: 'hard', press: 'sink', now: 'stack', tabbar: 'sticker' });
    // Marker sketch sinks its stickers through the shared press at once (snap), and keeps the Hearth parts otherwise.
    expect(themeKit('marker-day')).toMatchObject({ press: 'snap', glow: 'none', now: 'card', tabbar: 'bar' });
    expect(themeKit('e-ink').press).toBe('plain');
    // The same parts and moves by day and night: only the colour table differs.
    expect(themeKit('pop-night')).toEqual({ ...themeKit('pop-day'), look: POP_LOOKS.night });
    expect(themeKit('pop-day').look).toBe(POP_LOOKS.day);
    expect(themeKit('graphite')).toEqual({
      look: null,
      sticker: 'soft',
      press: 'lean',
      glow: 'edge',
      now: 'deck',
      tabbar: 'floating',
      face: GRAPHITE_FILLS.face,
      ground: { fill: GRAPHITE_FILLS.ground, light: GRAPHITE_GROUND_LIGHT },
      type: 'sans',
      head: 'number',
      groups: 'cards',
      done: 'flare',
      page: 'rise',
      hold: 'tray',
      swipe: 'well',
    });
  });

  // A new look is listed in three places (.docs/design/new-theme.md): these fail when one is missed.
  it('gives every hard-sticker theme a look of its own, and lists it as a Pop theme', () => {
    const hard = THEME_IDS.filter((id) => themeKit(id).sticker === 'hard');
    expect(THEME_IDS.filter(isPopTheme)).toEqual(hard);
    expect(THEME_IDS.filter((id) => themeKit(id).look)).toEqual(hard);
    expect(new Set(hard.map((id) => themeKit(id).look)).size).toBe(hard.length);
    expect(Object.values(POP_LOOKS)).toHaveLength(hard.length);
    expect(hard.map(themeLookScheme)).toEqual(hard.map((id) => (themeKit(id).look!.dark ? 'dark' : 'light')));
  });

  it('keeps the page glow on the Hearth themes and none on e-ink, Marker sketch and Pop', () => {
    expect(themeKit('ember-night').glow).toBe('page');
    expect(themeKit('sorbet-day').glow).toBe('page');
    for (const id of ['e-ink', 'marker-day', 'marker-night', 'pop-day'] as const) expect(themeKit(id).glow).toBe('none');
  });

  it('draws groups as cards only under Graphite, with the mock aisle card values', () => {
    for (const id of THEME_IDS) expect(themeKit(id).groups).toBe(id === 'graphite' ? 'cards' : 'list');
    expect(GRAPHITE_GROUP).toMatchObject({ radius: 24, gapTop: 12, head: { top: 14, x: 16, bottom: 6, icon: 16 }, row: { x: 16, minHeight: 54, gap: 13 }, divider: { left: 53, right: 14 }, tick: 26 });
    // The ring, top light and drop together are the rest shadow, split over the card's slices.
    expect(GRAPHITE_SHADOWS.rest).toBe(`${GRAPHITE_GROUP.topLight}, inset 0 0 0 1px ${GRAPHITE_GROUP.ring}, ${GRAPHITE_GROUP.drop}`);
  });

  it('flares the done moment only under Graphite, with the mock values', () => {
    for (const id of THEME_IDS) expect(themeKit(id).done).toBe(id === 'graphite' ? 'flare' : 'stamp');
    expect(GRAPHITE_DONE).toEqual({
      flare: { size: 60, scale: 9, peak: 0.45, peakAt: 0.25, fadeMs: 520, mid: 0.35, midAt: 0.55 },
      checkFrom: 0.3,
      ok: { ink: '#07140C', icon: 0.5 },
      strikeMs: 260,
      sink: { y: 2, scale: 0.985, textTo: 0.55, ms: 300 },
      leaveAfterMs: 700,
    });
  });

  it('has a kit for every theme', () => {
    for (const id of THEME_IDS) expect(themeKit(id).sticker).toMatch(/hard|soft|plain/);
  });
});

describe('soft drops', () => {
  it('has every hard drop size, each the mock resting shadow', () => {
    for (const size of Object.keys(POP_DROPS) as (keyof typeof POP_DROPS)[]) expect(SOFT_DROPS[size]).toBe(GRAPHITE_SHADOWS.rest);
    expect(softDropShadow('lift')).toBe(GRAPHITE_SHADOWS.lift);
    expect(softDropShadow([3, 5])).toBe(GRAPHITE_SHADOWS.rest);
    expect(softDropShadow('none')).toBe('none');
  });

  it('writes CSS variables for the web', () => {
    expect(softDropCssVars()).toContain(`--soft-drop-m:${GRAPHITE_SHADOWS.rest}`);
  });
});

describe('kit fills', () => {
  it('lights Graphite faces and ground from the mock, and leaves the other themes flat', () => {
    expect(GRAPHITE_FILLS.face).toBe('linear-gradient(180deg, #26262B, #1D1D21)');
    expect(GRAPHITE_FILLS.ground).toBe('linear-gradient(180deg, #111114 0px, #08080A 340px)');
    for (const id of THEME_IDS) if (id !== 'graphite') expect(themeKit(id)).toMatchObject({ face: null, ground: null, type: 'theme' });
  });

  it('sweeps the page under Pop, rises it under Graphite and shifts it elsewhere, with the mock page B values', () => {
    for (const id of THEME_IDS) expect(themeKit(id).page).toBe(id === 'graphite' ? 'rise' : id.startsWith('pop-') ? 'sweep' : 'shift');
    expect(GRAPHITE_PAGE).toMatchObject({ outMs: 120, outEase: [0.16, 1, 0.3, 1], fadeGain: 1.2 });
    // Page B arrives on the theme's own arrive (moves.js `M.arrive`): Graphite A1 wears Obsidian's motion.
    expect(GRAPHITE_PAGE.arrive).toBe(GRAPHITE_MOTION.arrive);
    expect(GRAPHITE_MOTION.arrive).toEqual({ staggerMs: 55, y: 34, scale: 0.94, spring: { response: 0.62, damping: 0.74 } });
  });
});
