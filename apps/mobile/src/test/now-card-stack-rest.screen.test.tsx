// The Pop Now card stack mounts two cards at rest, not three (HOUP-999).
// The card before the top one waits off the left edge for a pull back. It
// keeps its slot (a worklet holds that view) but draws its words only once a
// finger lands on the stack, or Home's today bar asks for a pull back.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { NowCardStack, ThemeProvider, type NowCardPagerHandle, type NowCardPagerItem } from '@homeup/ui';

const Icon = () => null;

afterEach(cleanup);

const ITEMS: NowCardPagerItem[] = ['Mow the lawn', 'Pay the rent', 'Bins out'].map((title, i) => ({
  id: `t${i}`,
  sectionId: 'tasks',
  Icon,
  eyebrow: 'Today',
  title,
}));

function mount(handle?: React.Ref<NowCardPagerHandle>) {
  return render(
    <ThemeProvider themeId="pop-day">
      <NowCardStack items={ITEMS} handle={handle} />
    </ThemeProvider>,
  );
}

const drawn = (view: ReturnType<typeof mount>) => ITEMS.filter((it) => view.queryAllByText(it.title).length > 0).map((it) => it.title);

describe('Now card stack at rest', () => {
  it('draws the top card and the one under it, not the card before', () => {
    const view = mount();
    expect(drawn(view)).toEqual(['Mow the lawn', 'Pay the rent']);
  });

  it('draws the card before once a finger lands on the stack', () => {
    const view = mount();
    const top = view.getByTestId('now-card-top');
    act(() => {
      fireEvent.touchStart(top, { touches: [{ force: 1, pageX: 0, pageY: 0, identifier: 0, target: top }], changedTouches: [{ force: 1, pageX: 0, pageY: 0, identifier: 0, target: top }] });
    });
    expect(drawn(view)).toEqual(['Mow the lawn', 'Pay the rent', 'Bins out']);
  });

  it('draws the card before when a pull back comes from outside, before the card moves', () => {
    const handle = React.createRef<NowCardPagerHandle>();
    const view = mount(handle);
    let to: string | null = null;
    act(() => {
      to = handle.current!.back();
    });
    expect(to).toBe('t2');
    expect(drawn(view)).toContain('Bins out');
  });

  it('starts that pull back within the wait even when the card is never measured', () => {
    vi.useFakeTimers();
    try {
      const handle = React.createRef<NowCardPagerHandle>();
      mount(handle);
      act(() => {
        handle.current!.back();
      });
      // While the pull back waits, the stack refuses another move.
      expect(handle.current!.next()).toBeNull();
      act(() => {
        vi.advanceTimersByTime(130);
      });
      // The wait is over and the step ran: the queue is busy with the pull, not stuck waiting.
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(handle.current!.next()).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
