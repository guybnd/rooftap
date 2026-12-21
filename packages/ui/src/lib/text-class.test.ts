import { describe, expect, it } from 'vitest';
import { cn } from './cn';
import { hasPrimaryText, popLinkClass, textClassInfo } from './text-class';

const SAMPLES = [
  undefined,
  '',
  'text-body',
  'font-semibold text-foreground',
  'font-bold',
  'font-heading text-title',
  'font-mono text-caption',
  'text-hero text-foreground',
  'text-display font-heading',
  'text-xs uppercase tracking-wide',
  'text-caption text-muted-foreground',
  'text-sm text-lg',
  'p-2 p-4 font-sans',
  '  text-primary   underline ',
  'text-[0.8rem] font-medium',
];

describe('textClassInfo', () => {
  it("gives the same merged class as cn('font-sans', className)", () => {
    for (const className of SAMPLES) expect(textClassInfo(className).merged).toBe(cn('font-sans', className));
  });

  it('reads the Pop checks as the old inline tests did', () => {
    expect(textClassInfo('text-display').display).toBe(true);
    expect(textClassInfo('text-display-x').display).toBe(false);
    expect(textClassInfo('font-mono text-xs').mono).toBe(true);
    expect(textClassInfo('text-caption').caption).toBe(true);
    expect(textClassInfo('text-xs uppercase').caption).toBe(false);
    expect(textClassInfo('text-hero-section').hero).toBe(true);
    expect(textClassInfo(undefined)).toEqual({ merged: 'font-sans', display: false, mono: false, caption: false, hero: false });
  });

  it('works each class list out once and hands back the same answer', () => {
    expect(textClassInfo('text-body text-foreground')).toBe(textClassInfo('text-body text-foreground'));
  });
});

describe('popLinkClass', () => {
  it('turns text-primary into an underlined ink link, and only that class', () => {
    expect(hasPrimaryText('text-primary font-bold')).toBe(true);
    expect(hasPrimaryText('text-primary-foreground')).toBe(false);
    expect(popLinkClass('font-bold text-primary')).toBe('font-bold text-foreground underline');
  });
});
