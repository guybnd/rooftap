import { describe, expect, it } from 'vitest';
import { inkClassName } from './pop-ink-class';

describe('inkClassName', () => {
  it('strips a light text colour so an icon on a bright Pop button takes ink', () => {
    expect(inkClassName('text-primary-foreground')).toBe('');
    expect(inkClassName('h-4 w-4 text-white')).toBe('h-4 w-4');
    expect(inkClassName('text-foreground shrink-0')).toBe('shrink-0');
  });
  it('leaves other classes and dark or muted colours alone', () => {
    expect(inkClassName('text-muted-foreground')).toBeNull();
    expect(inkClassName('text-primary')).toBeNull();
    expect(inkClassName('text-primary-foreground/80')).toBeNull();
    expect(inkClassName(undefined)).toBeNull();
  });
});
