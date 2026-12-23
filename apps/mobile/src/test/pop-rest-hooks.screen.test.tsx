// Pop pieces at rest mount only the animation work they need (Pop batch 4).
// A page of Pop rows and buttons paid for worklets that only Marker reads
// (a sticker's pressed fill) and for a strike line that never moves on a row
// that was already done. Counting useAnimatedStyle and useSharedValue at mount
// keeps a shared piece from growing them back for every instance.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Text } from 'react-native';
import { POP_LOOKS } from '@homeup/core';

const counts = vi.hoisted(() => ({ style: 0, value: 0, reaction: 0 }));
vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const style = stub.useAnimatedStyle as (...a: unknown[]) => unknown;
  const value = stub.useSharedValue as (...a: unknown[]) => unknown;
  const reaction = stub.useAnimatedReaction as (...a: unknown[]) => unknown;
  const counted: Record<string, unknown> = {
    useAnimatedReaction: (...args: unknown[]) => {
      // Only the sticker's own (the theme and the rest of the tree run theirs).
      if (new Error().stack?.includes('pop-press')) counts.reaction += 1;
      return reaction(...args);
    },
    useAnimatedStyle: (...args: unknown[]) => {
      // The theme hosts the app's shared swipe slots (swipe-lane.tsx), one set for every row: not a piece's own.
      if (!new Error().stack?.includes('swipe-lane')) counts.style += 1;
      return style(...args);
    },
    useSharedValue: (...args: unknown[]) => {
      if (!new Error().stack?.includes('swipe-lane')) counts.value += 1;
      return value(...args);
    },
  };
  // The stub answers any name; keep that and swap only the two counted hooks.
  return new Proxy(stub, { get: (t, k) => (typeof k === 'string' && k in counted ? counted[k] : Reflect.get(t, k)) });
});

import { renderHook } from '@testing-library/react';
import { ScratchOff, StickerPressable, ThemeProvider, popSticker, useSteadyStyle } from '@homeup/ui';

const STICKER = { borderWidth: 2.5, borderColor: '#161616', borderRadius: 999, backgroundColor: '#FFE566', boxShadow: '3px 4px 0px 0px #161616' } as const;

afterEach(() => {
  cleanup();
  counts.style = 0;
  counts.value = 0;
  counts.reaction = 0;
});

function mount(node: React.ReactNode) {
  return render(<ThemeProvider themeId="pop-day">{node}</ThemeProvider>);
}

describe('Pop pieces at rest', () => {
  it('a done row that is not drawing its strike mounts no shared value or animated style', () => {
    mount(
      <ScratchOff done animate={false}>
        <Text>Mow the lawn</Text>
      </ScratchOff>,
    );
    expect(counts).toEqual({ style: 0, value: 0, reaction: 0 });
  });

  // HOUP-1018: the shadow under the sticker mounts once the sticker is first pressed; until then one
  // reaction waits for the press in place of its animated style. Worklets at rest stay at three.
  it('a Pop sticker runs two animated styles and one reaction at rest (sink, held drop, under waits), none for Marker’s pressed fill', () => {
    mount(
      <StickerPressable accessibilityRole="button" style={STICKER}>
        <Text>Save</Text>
      </StickerPressable>,
    );
    expect(counts.style).toBeLessThanOrEqual(2);
    expect(counts.reaction).toBe(1);
    expect(counts.style + counts.reaction).toBeLessThanOrEqual(3);
  });

  it('a sticker with a pressed fill still dims its face and drops its shadow', () => {
    mount(
      <StickerPressable accessibilityRole="button" style={STICKER} pressedFill="#E0C850">
        <Text>Save</Text>
      </StickerPressable>,
    );
    expect(counts.style).toBe(4);
  });
});

describe('a sticker style stays the same object between draws', () => {
  it('popSticker hands back one object per fill and ink', () => {
    expect(popSticker('#FFE566')).toBe(popSticker('#FFE566'));
    expect(popSticker('#FFE566', POP_LOOKS.day, '#000000')).not.toBe(popSticker('#FFE566'));
  });

  it('a fresh array of the same parts keeps the last style, so the press does not split it again', () => {
    const a = { color: 'red' };
    const b = { padding: 4 };
    const { result, rerender } = renderHook(({ s }) => useSteadyStyle(s), { initialProps: { s: [a, b] as unknown } });
    const first = result.current;
    rerender({ s: [a, b] });
    expect(result.current).toBe(first);
    rerender({ s: [a, { padding: 4 }] });
    expect(result.current).not.toBe(first);
  });
});
