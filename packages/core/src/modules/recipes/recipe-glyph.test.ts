import { describe, expect, it } from 'vitest';
import { recipeGlyph } from './recipes';

describe('recipeGlyph', () => {
  it('picks the dish from the title before the method', () => {
    expect(recipeGlyph('Lasagne', 'baking')).toBe('🍝');
    expect(recipeGlyph('Green curry', 'cooking')).toBe('🍛');
    expect(recipeGlyph('Banana bread', 'baking')).toBe('🍞');
  });
  it('falls back to the method, with a plate for cooking', () => {
    expect(recipeGlyph('Nan special', 'cooking')).toBe('🍽️');
    expect(recipeGlyph('Nan special', 'baking')).toBe('🧁');
    expect(recipeGlyph(null, null)).toBe('🍽️');
  });
});
