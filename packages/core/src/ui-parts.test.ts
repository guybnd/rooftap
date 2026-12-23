import { describe, expect, it } from 'vitest';
import { dragNumberText, dragNumberValue } from './ui-parts';

const whole = { min: 0, max: 99, precision: 0, trim: true };

describe('dragNumberValue', () => {
  it('leaves an amount alone when the field closes with nothing typed', () => {
    // Half a cup shows rounded in a whole-number field, 250 is over the top.
    expect(dragNumberValue(dragNumberText(0.5, 0, true), 0.5, whole)).toBe(0.5);
    expect(dragNumberValue('250', 250, whole)).toBe(250);
    expect(dragNumberValue('', null, whole)).toBeNull();
  });

  it('takes what was typed, rounded and inside the limits', () => {
    expect(dragNumberValue('3', 0.5, whole)).toBe(3);
    expect(dragNumberValue('0.75', 0.5, { ...whole, precision: 2 })).toBe(0.75);
    expect(dragNumberValue('1000', 2, whole)).toBe(99);
    expect(dragNumberValue('abc', 2, whole)).toBe(2);
  });

  it.each([['1/2', 0.5], ['1 1/2', 1.5], ['½', 0.5], ['1,5', 1.5], ['1,250.50', 1250.5], ['0', 0], ['0,5', 0.5]])('reads "%s" as %d', (typed, value) => {
    expect(dragNumberValue(typed, 2, { min: 0, max: 9999, precision: 2, trim: true })).toBe(value);
  });

  it('clears to nothing, or to zero where a number is needed', () => {
    expect(dragNumberValue('', 2, whole)).toBeNull();
    expect(dragNumberValue('', 2, { ...whole, allowEmpty: false })).toBe(0);
  });
});
