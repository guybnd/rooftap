import { describe, expect, it } from 'vitest';
import { inkClassName } from './pop-ink-class';

describe('inkClassName', () => {
  it('strips a light text colour so an icon on a bright Pop button takes ink', () => {
    expect(inkClassName('text-primary-foreground')).toEqual({ className: '', soft: false });
    expect(inkClassName('text-secondary-foreground')).toEqual({ className: '', soft: false });
    expect(inkClassName('h-4 w-4 text-white')).toEqual({ className: 'h-4 w-4', soft: false });
    expect(inkClassName('text-foreground shrink-0')).toEqual({ className: 'shrink-0', soft: false });
  });
  it('gives a muted icon the soft ink, as its label has', () => {
    expect(inkClassName('text-muted-foreground h-4')).toEqual({ className: 'h-4', soft: true });
  });
  it('leaves other classes and dark colours alone', () => {
    expect(inkClassName('text-primary')).toBeNull();
    expect(inkClassName('text-primary-foreground/80')).toBeNull();
    expect(inkClassName(undefined)).toBeNull();
  });
});
