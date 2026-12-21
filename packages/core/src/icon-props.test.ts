import { describe, expect, it } from 'vitest';
import { iconPropsEqual } from './icon-props';

describe('iconPropsEqual', () => {
  it('skips when every prop is identical', () => {
    expect(iconPropsEqual({ size: 16, color: '#000' }, { size: 16, color: '#000' })).toBe(true);
  });

  it('redraws when a prop changes, appears or goes', () => {
    expect(iconPropsEqual({ size: 16 }, { size: 18 })).toBe(false);
    expect(iconPropsEqual({ size: 16 }, { size: 16, color: 'red' })).toBe(false);
    expect(iconPropsEqual({ size: 16, color: 'red' }, { size: 16, strokeWidth: 2 })).toBe(false);
  });

  it('treats a fresh style with the same values as unchanged', () => {
    expect(iconPropsEqual({ style: { marginTop: 2 } }, { style: { marginTop: 2 } })).toBe(true);
    expect(iconPropsEqual({ style: [{ opacity: 0.5 }, null] }, { style: [{ opacity: 0.5 }, null] })).toBe(true);
    expect(
      iconPropsEqual({ style: { transform: [{ rotate: '90deg' }] } }, { style: { transform: [{ rotate: '90deg' }] } }),
    ).toBe(true);
  });

  it('redraws when a style value changes', () => {
    expect(iconPropsEqual({ style: { marginTop: 2 } }, { style: { marginTop: 3 } })).toBe(false);
    expect(iconPropsEqual({ style: [{ opacity: 0.5 }] }, { style: [{ opacity: 0.5 }, { opacity: 1 }] })).toBe(false);
    expect(
      iconPropsEqual({ style: { transform: [{ rotate: '90deg' }] } }, { style: { transform: [{ rotate: '0deg' }] } }),
    ).toBe(false);
  });

  it('compares non-style objects by identity, so a new handler redraws', () => {
    const onPress = () => {};
    expect(iconPropsEqual({ onPress }, { onPress })).toBe(true);
    expect(iconPropsEqual({ onPress }, { onPress: () => {} })).toBe(false);
    expect(iconPropsEqual({ fill: { a: 1 } }, { fill: { a: 1 } })).toBe(false);
  });
});
