import { describe, expect, it, vi } from 'vitest';
import { registerSketchHue } from './sketch-hue';

describe('registerSketchHue', () => {
  it('registers nothing off the sketch looks', () => {
    const register = vi.fn(() => () => {});
    expect(registerSketchHue(false, { register }, 'k', 'teal')).toBeUndefined();
    expect(register).not.toHaveBeenCalled();
  });

  it('registers the hue under a sketch look and hands back its undo', () => {
    const undo = vi.fn();
    const register = vi.fn(() => undo);
    const cleanup = registerSketchHue(true, { register }, 'k', 'teal');
    expect(register).toHaveBeenCalledWith('k', 'teal');
    cleanup?.();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('does nothing outside a box', () => {
    expect(registerSketchHue(true, null, 'k', 'teal')).toBeUndefined();
  });
});
