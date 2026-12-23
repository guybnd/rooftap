import { describe, expect, it } from 'vitest';
import { GRAPHITE_COLORS, POP_INK, POP_LOOKS, SWITCH_KNOB, switchDropCss, switchLook, switchSink, themeKit } from './index';

/** The night look's colours under short names. */
const NIGHT = POP_LOOKS.night;
const VAPOR = { ...NIGHT, ...NIGHT.blocks, sub: NIGHT.textSoft };

// HOUP-695: the pick page mock's values (look C, colour A). A change here changes the picked look.
describe('switch look', () => {
  it('keeps the mock sizes: a 60 by 20 track, a 30 px knob that overhangs it and slides 35 px', () => {
    expect(SWITCH_KNOB.track).toEqual({ width: 60, height: 20, border: 2.5 });
    expect(SWITCH_KNOB.knob).toEqual({ size: 30, border: 2.5, top: -7.5, left: -5, travel: 35 });
    expect(SWITCH_KNOB.glyph.size).toBe(18);
    expect(SWITCH_KNOB.glyph.stroke).toBe(3.4);
    // The knob ends at the track's far edge plus its overhang when on.
    const inner = SWITCH_KNOB.track.width - 2 * SWITCH_KNOB.track.border;
    expect(SWITCH_KNOB.knob.left + SWITCH_KNOB.knob.travel + SWITCH_KNOB.knob.size).toBe(inner - SWITCH_KNOB.knob.left);
  });

  it('Pop by day: ink outlines and drops, white off, the screen accent on', () => {
    const look = switchLook(themeKit('pop-day'), '#C4F030')!;
    expect(look.kind).toBe('hard');
    expect(look.off.track).toBe('#FFFFFF');
    expect(look.on.track).toBe('#C4F030');
    expect(look.on.outline).toBe(POP_INK);
    expect(switchDropCss(look.on.trackDrop)).toBe(`2px 2px 0px 0px ${POP_INK}`);
    expect(switchDropCss(look.on.knobDrop)).toBe(`2.5px 2.5px 0px 0px ${POP_INK}`);
    expect(switchSink(look)).toBe(2);
  });

  it('Vapor: lavender off on the ground, lemon on with a pink drop, sinks 3 px', () => {
    const look = switchLook(themeKit('pop-night'), '#C4F030')!;
    expect(look.off).toMatchObject({ track: VAPOR.ground, outline: VAPOR.lavender, trackDrop: { offset: [3, 3], color: VAPOR.lavender } });
    expect(look.on).toMatchObject({ track: VAPOR.lemon, outline: VAPOR.ink, trackDrop: { offset: [3, 3], color: VAPOR.pink } });
    expect(look.on.knobDrop).toEqual({ offset: [2, 2], color: VAPOR.ink });
    expect(switchSink(look)).toBe(3);
  });

  it('Graphite: the same shape soft, its own accent on, scales on press', () => {
    const look = switchLook(themeKit('graphite'), '#C4F030')!;
    expect(look).toMatchObject({ kind: 'soft', press: 'scale' });
    expect(look.off.track).toBe(GRAPHITE_COLORS.raised);
    expect(look.on.track).toBe(GRAPHITE_COLORS.accent);
    expect(look.on.outline).toBe('transparent');
    expect(SWITCH_KNOB.pressScale).toBe(0.96);
  });

  it('the Hearth themes keep their small switch', () => {
    for (const id of ['ember-day', 'ember-night', 'sorbet-day', 'e-ink', 'marker-day'] as const) {
      expect(switchLook(themeKit(id), '#000')).toBeNull();
    }
  });
});
