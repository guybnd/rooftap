// HOUP-988: the shared phone icon wrapper. It must register the className
// tone on the wrapper (the type screens render, or icons draw black, HOUP-307)
// and skip redraws when props are unchanged.
import { createElement, forwardRef, type Ref } from 'react';
import { describe, expect, it, vi } from 'vitest';

const cssInterop = vi.fn();
vi.mock('nativewind', () => ({ cssInterop }));

const { defineIcon, ICON_CLASSNAME_MAPPING } = await import('./define-icon');

describe('defineIcon', () => {
  it('registers the className tone on the wrapper it returns', () => {
    const Glyph = forwardRef((_props: { color?: string }, _ref: Ref<unknown>) => null);
    const Icon = defineIcon(Glyph);
    expect(Icon).not.toBe(Glyph);
    expect(cssInterop).toHaveBeenCalledWith(Icon, ICON_CLASSNAME_MAPPING);
    expect(ICON_CLASSNAME_MAPPING.className.nativeStyleToProp).toEqual({ color: true, opacity: true });
  });

  it('is a memo around the glyph with the shared icon comparator', async () => {
    const { iconPropsEqual } = await import('@homeup/core');
    const Glyph = (_props: { size?: number }) => null;
    const Icon = defineIcon(Glyph) as unknown as { type: unknown; compare: unknown; $$typeof: symbol };
    expect(Icon.$$typeof).toBe(Symbol.for('react.memo'));
    expect(Icon.type).toBe(Glyph);
    expect(Icon.compare).toBe(iconPropsEqual);
    expect(createElement(Icon as never, { size: 16 }).props).toEqual({ size: 16 });
  });
});
