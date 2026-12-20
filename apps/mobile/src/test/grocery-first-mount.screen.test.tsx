// Groceries' first visit stalled 1.4 s on Guy's phone (Dec 20): every row
// mounted its own price editor (a keyboard watch, a gesture, an animated
// style), a hold fill (four views and three animated styles) and a focus
// flash, and the screen ran the hooks of six closed sheets. A row at rest now
// mounts none of them: each part mounts when it is used (HOUP-966).
import { describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Text } from 'react-native';
import { HoldFillOverlay } from '@homeup/ui';
import { FocusTarget } from '@/components/focus-flash';
import { renderScreen } from './render-screen';

const calls = vi.hoisted(() => ({ keyboard: 0, animatedStyle: 0 }));

vi.mock('react-native-reanimated', async () => {
  const real = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const useAnimatedStyle = (...a: unknown[]) => {
    calls.animatedStyle++;
    return (real.useAnimatedStyle as (...x: unknown[]) => unknown)(...a);
  };
  return new Proxy(real, { get: (t, k) => (k === 'useAnimatedStyle' ? useAnimatedStyle : (t as Record<string | symbol, unknown>)[k]) });
});
vi.mock('react-native-keyboard-controller', async () => {
  const { stubModule } = await import('./stub-module');
  return stubModule({
    useAnimatedKeyboard: () => {
      calls.keyboard++;
      return { height: { value: 0 }, state: { value: 0 } };
    },
  });
});

const ROWS = 20;
const items = Array.from({ length: ROWS }, (_, i) => ({
  id: `g${i}`,
  name: `Item ${i}`,
  status: i % 4 === 0 ? 'have' : 'needed',
  aisle: ['Dairy', 'Bakery', 'Produce'][i % 3],
  price_cents: 250 + i,
  quantity: 1,
  sort_order: i,
  status_changed_at: '2026-12-01T00:00:00Z',
}));

describe('Groceries first mount', () => {
  it('mounts no price editor, keyboard watch or closed sheet for rows at rest', async () => {
    const { default: Screen } = await import('../app/(tabs)/groceries/index');
    calls.keyboard = 0;
    calls.animatedStyle = 0;
    const r = await renderScreen(Screen, { tables: { grocery_items: items } as never, modules: ['groceries'] });
    expect(r.text()).toContain('Item 19');
    // main: one keyboard watch per priced row plus the closed sheets' (23 for 20 rows).
    expect(calls.keyboard).toBe(0);
    // main: 330 animated styles for 20 rows; the rest belong to the swipe and the row press.
    expect(calls.animatedStyle).toBeLessThan(ROWS * 11);
    r.unmount();
  });

  it('opens the price editor on a tap and closes it again', async () => {
    const { default: Screen } = await import('../app/(tabs)/groceries/index');
    const r = await renderScreen(Screen, { tables: { grocery_items: items } as never, modules: ['groceries'] });
    expect(screen.queryByText('Price of Item 1')).toBeNull();
    fireEvent.click(screen.getByText('$2.51'));
    await act(async () => {
      await new Promise((res) => setTimeout(res, 20));
    });
    expect(screen.getByText('Price of Item 1')).toBeTruthy();
    expect(calls.keyboard).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText('Done'));
    await act(async () => {
      await new Promise((res) => setTimeout(res, 0));
    });
    expect(screen.queryByText('Price of Item 1')).toBeNull();
    r.unmount();
  });
});

describe('Groceries quick add', () => {
  it('redraws only its own row while you type', async () => {
    const { default: Screen } = await import('../app/(tabs)/groceries/index');
    const r = await renderScreen(Screen, { tables: { grocery_items: items } as never, modules: ['groceries'] });
    const field = screen.getAllByPlaceholderText(/^Add to dairy/)[0];
    calls.animatedStyle = 0;
    await act(async () => {
      fireEvent.change(field, { target: { value: 'Butt' } });
    });
    // main: every visible row's wrappers drew again on each keystroke (40 styles for 20 rows).
    expect(calls.animatedStyle).toBeLessThan(5);
    expect((field as HTMLInputElement).value).toBe('Butt');
    r.unmount();
  });
});

describe('HoldFillOverlay', () => {
  it('draws nothing at rest, draws during a hold and leaves after the retreat', async () => {
    vi.useFakeTimers();
    try {
      const r = render(<HoldFillOverlay progress={0} />);
      expect(r.container.childElementCount).toBe(0);
      r.rerender(<HoldFillOverlay progress={0.5} />);
      expect(r.container.childElementCount).toBe(1);
      // An early lift eases out first, so the bars stay for the retreat.
      r.rerender(<HoldFillOverlay progress={0} />);
      expect(r.container.childElementCount).toBe(1);
      await act(async () => {
        vi.advanceTimersByTime(250);
      });
      expect(r.container.childElementCount).toBe(0);
      r.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('FocusTarget', () => {
  it('adds nothing around a row that is not the linked one', () => {
    const r = render(
      <FocusTarget focused={false}>
        <Text>Row</Text>
      </FocusTarget>,
    );
    expect(r.container.firstElementChild?.textContent).toBe('Row');
    expect(r.container.firstElementChild?.childElementCount).toBe(0);
    r.unmount();
  });

  it('wraps and flashes the linked row', () => {
    const r = render(
      <FocusTarget focused>
        <Text>Row</Text>
      </FocusTarget>,
    );
    expect(r.container.firstElementChild?.childElementCount).toBe(2);
    r.unmount();
  });
});
