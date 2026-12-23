// Graphite's hold on a row (HOUP-730, round 3 pick "lift + tray"). Springs
// jump to their end here, so these tests check what the tray offers and does;
// how it moves is filmed on the emulator against the mock.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { GRAPHITE_HOLD } from '@homeup/core';

vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule({ ...stub, useReducedMotion: () => false }, { capitalised: 'chain' });
});

const { HoldTrayHost, Text, ThemeProvider, openHoldTray, trayActsFrom } = await import('@homeup/ui');

const moves = () => {
  const calls: string[] = [];
  const acts = [
    { key: 'done', label: 'Done', kind: 'done' as const, onPress: () => calls.push('toggle'), onOwn: () => calls.push('done move') },
    { key: 'tomorrow', label: 'Tomorrow', kind: 'tomorrow' as const, onPress: () => calls.push('snooze'), onOwn: () => calls.push('snooze move') },
    { key: 'mine', label: 'Mine', kind: 'mine' as const, onPress: () => calls.push('mine') },
    { key: 'more', label: 'More', kind: 'more' as const, onPress: () => calls.push('sheet') },
  ];
  return { calls, acts };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Graphite hold tray (HOUP-730)', () => {
  it("offers the mock's four buttons, in its order, from the row's lift moves", () => {
    const { acts } = moves();
    expect(trayActsFrom(acts).map((a) => a.label)).toEqual(['Done', 'Tomorrow', 'Edit', 'Assign']);
  });

  it("adds Later after Tomorrow when the row's swipe line has it, and Later runs the line's Later move (HOUP-881)", () => {
    const { calls, acts } = moves();
    const lines = [
      { label: 'Tomorrow', kind: 'tomorrow' as const, onPress: () => calls.push('tomorrow line') },
      { id: 'later' as const, label: 'Later', kind: 'more' as const, onPress: () => calls.push('pick a date') },
    ];
    const tray = trayActsFrom(acts, lines);
    expect(tray.map((a) => a.label)).toEqual(['Done', 'Tomorrow', 'Later', 'Edit', 'Assign']);
    const closed = vi.fn();
    const view = render(
      <ThemeProvider themeId="graphite">
        <HoldTrayHost />
      </ThemeProvider>
    );
    act(() => {
      openHoldTray({ rect: { x: 0, y: 100, width: 360, height: 66 }, node: <Text>Bins out</Text>, acts: tray, sectionId: 'household', onClosed: closed });
    });
    act(() => void fireEvent.click(view.getByLabelText('Later')));
    act(() => void vi.advanceTimersByTime(1500));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['pick a date']);
  });

  it('adds no Later when the line has none, or only a different more move (HOUP-881)', () => {
    const { acts } = moves();
    const noop = () => {};
    expect(trayActsFrom(acts, [{ label: 'Tomorrow', kind: 'tomorrow' as const, onPress: noop }]).map((a) => a.label)).toEqual(['Done', 'Tomorrow', 'Edit', 'Assign']);
    expect(trayActsFrom(acts, [{ label: 'Directions', kind: 'more' as const, onPress: noop }]).map((a) => a.label)).toEqual(['Done', 'Tomorrow', 'Edit', 'Assign']);
    // Found by its id, not its words: a renamed Later still shows.
    expect(trayActsFrom(acts, [{ id: 'later' as const, label: 'Snooze', kind: 'more' as const, onPress: noop }]).map((a) => a.key)).toEqual(['done', 'tomorrow', 'later', 'edit', 'who']);
  });

  it('closes, then plays the move: Done and Tomorrow use the row\'s own leave, Edit and Assign open the sheet', () => {
    for (const [label, want] of [
      ['Done', 'done move'],
      ['Tomorrow', 'snooze move'],
      ['Edit', 'sheet'],
      ['Assign', 'sheet'],
    ] as const) {
      const { calls, acts } = moves();
      const closed = vi.fn();
      const view = render(
        <ThemeProvider themeId="graphite">
          <HoldTrayHost />
        </ThemeProvider>
      );
      act(() => {
        openHoldTray({ rect: { x: 0, y: 100, width: 360, height: 66 }, node: <Text>Bins out</Text>, acts: trayActsFrom(acts), sectionId: 'household', onClosed: closed });
      });
      expect(view.getAllByText('Bins out')).toHaveLength(1);
      act(() => void fireEvent.click(view.getByLabelText(label)));
      act(() => void vi.advanceTimersByTime(1500));
      expect(closed).toHaveBeenCalledTimes(1);
      expect(calls).toEqual([want]);
      expect(view.queryByText('Bins out')).toBeNull();
      view.unmount();
    }
  });

  it('ignores a tap on the dim just after the lift, then puts the row back on a later one', () => {
    const { acts } = moves();
    const closed = vi.fn();
    const view = render(
      <ThemeProvider themeId="graphite">
        <HoldTrayHost />
      </ThemeProvider>
    );
    act(() => {
      openHoldTray({ rect: { x: 0, y: 100, width: 360, height: 66 }, node: <Text>Bins out</Text>, acts: trayActsFrom(acts), sectionId: 'household', onClosed: closed });
    });
    act(() => void fireEvent.click(view.getByLabelText('Put the row back')));
    expect(closed).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(GRAPHITE_HOLD.tapGuardMs + 10));
    act(() => void fireEvent.click(view.getByLabelText('Put the row back')));
    act(() => void vi.advanceTimersByTime(1500));
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('holds one row at a time: a second hold is turned down, so no row is left hidden', () => {
    const { acts } = moves();
    render(
      <ThemeProvider themeId="graphite">
        <HoldTrayHost />
      </ThemeProvider>
    );
    const spec = { rect: { x: 0, y: 100, width: 360, height: 66 }, node: <Text>Bins out</Text>, acts: trayActsFrom(acts), sectionId: 'household', onClosed: vi.fn() };
    let first = false;
    let second = true;
    act(() => {
      first = openHoldTray(spec);
      second = openHoldTray({ ...spec, node: <Text>Call the dentist</Text> });
    });
    expect([first, second]).toEqual([true, false]);
  });
});
