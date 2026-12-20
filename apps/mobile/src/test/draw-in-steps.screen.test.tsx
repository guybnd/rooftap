// HOUP-965: a long list draws its top rows first, then the rest a few per frame,
// so a page shows before every row is built. Rows that come later show at once.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const { DrawInSteps, DrawLater, Text } = await import('@homeup/ui');
const { DRAW_STEPS } = await import('@homeup/core');

type Group = { key: string; items: string[] };
const groups = (n: number): Group[] => [
  { key: 'today', items: Array.from({ length: n }, (_, i) => `row ${i}`) },
  { key: 'tomorrow', items: ['later row'] },
];

function List({ data }: { data: Group[] }) {
  return (
    <DrawInSteps groups={data} items={(g) => g.items}>
      {(group, drawn) => (
        <React.Fragment key={group.key}>
          {drawn.map((row) => (
            <Text key={row}>{row}</Text>
          ))}
        </React.Fragment>
      )}
    </DrawInSteps>
  );
}

const count = (c: HTMLElement) => (c.textContent?.match(/row/g) ?? []).length;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('DrawInSteps', () => {
  it('draws the first rows at once, then the rest step by step, then new rows at once', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const view = render(<List data={groups(30)} />);
    expect(count(view.container)).toBe(DRAW_STEPS.first);
    act(() => void vi.advanceTimersToNextFrame());
    expect(count(view.container)).toBe(DRAW_STEPS.first + DRAW_STEPS.step);
    for (let i = 0; i < 10; i++) act(() => void vi.advanceTimersToNextFrame());
    expect(count(view.container)).toBe(31);
    view.rerender(<List data={groups(33)} />);
    expect(count(view.container)).toBe(34);
  });

  it('steps again when many rows land after a short first draw', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const view = render(<List data={groups(2)} />);
    expect(count(view.container)).toBe(3);
    view.rerender(<List data={groups(30)} />);
    expect(count(view.container)).toBe(3 + DRAW_STEPS.step);
    for (let i = 0; i < 10; i++) act(() => void vi.advanceTimersToNextFrame());
    expect(count(view.container)).toBe(31);
  });

  it('DrawLater draws its part one frame after mount', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const view = render(
      <DrawLater>
        <Text>tiles</Text>
      </DrawLater>
    );
    expect(view.container.textContent).toBe('');
    act(() => void vi.advanceTimersToNextFrame());
    expect(view.container.textContent).toBe('tiles');
  });
});
