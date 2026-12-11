import { describe, expect, it } from 'vitest';
import {
  PICKER_DRUM,
  TIME_DRUM_MINUTES,
  drumFlingTarget,
  isStaleTimeEcho,
  PICKER_ECHO_MS,
  drumOffset,
  drumIndexAt,
  moveTimeDrum,
  parsePickerTime,
  pickerDropCss,
  pickerLook,
  sameTime,
  timeChipLabel,
  timeDrumIndexes,
} from './picker-look';
import { POP_INK, VAPOR } from './pop-theme';

describe('time drums', () => {
  it('keeps the HH:MM contract and seeds 9:00', () => {
    expect(parsePickerTime('07:30')).toEqual({ h: 7, m: 30 });
    expect(parsePickerTime('19:05:00')).toEqual({ h: 19, m: 5 });
    expect(parsePickerTime('')).toEqual({ h: 9, m: 0 });
    expect(parsePickerTime('25:00')).toEqual({ h: 9, m: 0 });
  });

  it('places the drums: hour 1-12, minutes in fives, AM/PM', () => {
    expect(timeDrumIndexes('07:30')).toEqual({ hour: 6, minute: 6, period: 0 });
    expect(timeDrumIndexes('00:00')).toEqual({ hour: 11, minute: 0, period: 0 });
    expect(timeDrumIndexes('12:55')).toEqual({ hour: 11, minute: 11, period: 1 });
    expect(timeDrumIndexes('21:32')).toEqual({ hour: 8, minute: 6, period: 1 });
    expect(TIME_DRUM_MINUTES).toHaveLength(12);
  });

  it('moves one drum and keeps the others', () => {
    expect(moveTimeDrum('07:30', 'hour', 7)).toBe('08:30');
    expect(moveTimeDrum('19:30', 'hour', 11)).toBe('12:30');
    expect(moveTimeDrum('07:30', 'hour', 11)).toBe('00:30');
    expect(moveTimeDrum('07:30', 'minute', 9)).toBe('07:45');
    expect(moveTimeDrum('07:30', 'period', 1)).toBe('19:30');
    expect(moveTimeDrum('12:10', 'period', 0)).toBe('00:10');
    expect(moveTimeDrum('00:10', 'period', 1)).toBe('12:10');
  });

  it('labels chips like the mock and matches them', () => {
    expect(timeChipLabel('06:30')).toBe('6:30');
    expect(timeChipLabel('20:00')).toBe('8:00');
    expect(sameTime('07:30:00', '07:30')).toBe(true);
    expect(sameTime('', '07:30')).toBe(false);
  });

  it('snaps an offset and a flick to a row', () => {
    expect(drumIndexAt(-PICKER_DRUM.row * 3.4, 12)).toBe(3);
    expect(drumIndexAt(100, 12)).toBe(0);
    expect(drumIndexAt(-10000, 12)).toBe(11);
    // a flick upward (negative speed) carries on to a later row
    expect(drumFlingTarget(-PICKER_DRUM.row * 2, -1000, 12)).toBe(5);
  });
});

describe('pickerLook', () => {
  it('is the mock by day: accent band, ink outline, 3 px ink drop', () => {
    const look = pickerLook({ sticker: 'hard' }, false, '#C4F030')!;
    expect(look.band).toBe('#C4F030');
    expect(look.bandOutline).toBe(POP_INK);
    expect(pickerDropCss(look.bandDrop)).toBe(`3px 3px 0px 0px ${POP_INK}`);
    expect(look.face).toBe('pop');
  });
  it('is lemon with a pink drop in Vapor', () => {
    const look = pickerLook({ sticker: 'hard' }, true, '#C4F030')!;
    expect(look.band).toBe(VAPOR.lemon);
    expect(look.bandOutline).toBe(VAPOR.ink);
    expect(pickerDropCss(look.bandDrop)).toBe(`3px 3px 0px 0px ${VAPOR.pink}`);
  });
  it('is soft coral in Graphite and null for Hearth', () => {
    const look = pickerLook({ sticker: 'soft' }, true, '#C4F030')!;
    expect(look.kind).toBe('soft');
    expect(look.band).toBe('#FF7A59');
    expect(look.face).toBe('sans');
    expect(pickerLook({ sticker: 'plain' }, false, '#C4F030')).toBeNull();
  });
});

// The phone drum calls these on the UI thread (pan, tap, roll). Without the
// directive Android throws "Tried to synchronously call a Remote Function".
describe('drum maths runs as worklets', () => {
  it.each([
    ['drumOffset', drumOffset],
    ['drumIndexAt', drumIndexAt],
    ['drumFlingTarget', drumFlingTarget],
  ])('%s carries the worklet directive', (_name, fn) => {
    expect(fn.toString()).toMatch(/['"]worklet['"]/);
  });
});

describe('drums in turn', () => {
  it('a flick of the hours keeps the minutes the drag set', () => {
    const afterDrag = moveTimeDrum('07:30', 'minute', 10);
    expect(afterDrag).toBe('07:50');
    expect(moveTimeDrum(afterDrag, 'hour', 11)).toBe('00:50');
  });
});

describe('echoes of older saves', () => {
  const sent = [
    { t: '07:25', at: 1000 },
    { t: '07:20', at: 1500 },
  ];
  it('ignores a time the picker sent before its last one, just after the send', () => {
    expect(isStaleTimeEcho('07:25', sent, 2000)).toBe(true);
    expect(isStaleTimeEcho('07:20:00', sent, 2000)).toBe(false);
    expect(isStaleTimeEcho('09:00', sent, 2000)).toBe(false);
    expect(isStaleTimeEcho('07:25', [], 2000)).toBe(false);
  });
  it('takes an older time later on: a reset, or another event', () => {
    expect(isStaleTimeEcho('07:25', sent, 1500 + PICKER_ECHO_MS + 1)).toBe(false);
  });
});
