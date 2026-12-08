import { describe, expect, it } from 'vitest';
import { THEME_IDS } from './theme-colors';
import { GRAPHITE_SHADOWS } from './graphite-theme';
import { POP_DROPS } from './pop-sticker';
import { SOFT_DROPS, softDropCssVars, softDropShadow, themeKit } from './theme-kit';

describe('themeKit', () => {
  it('gives Pop hard stickers and the sink press, Graphite soft stickers, the lean press and the edge light', () => {
    expect(themeKit('pop-day')).toMatchObject({ sticker: 'hard', press: 'sink', now: 'stack', tabbar: 'sticker' });
    expect(themeKit('pop-night')).toEqual(themeKit('pop-day'));
    expect(themeKit('graphite')).toEqual({ sticker: 'soft', press: 'lean', glow: 'edge', now: 'deck', tabbar: 'floating' });
  });

  it('keeps the page glow on the Hearth themes and none on e-ink, Marker sketch and Pop', () => {
    expect(themeKit('ember-night').glow).toBe('page');
    expect(themeKit('sorbet-day').glow).toBe('page');
    for (const id of ['e-ink', 'marker-day', 'marker-night', 'pop-day'] as const) expect(themeKit(id).glow).toBe('none');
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
