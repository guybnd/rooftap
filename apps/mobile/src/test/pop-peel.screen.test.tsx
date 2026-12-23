// Pop's peel swipe (Hearth 8.2, Guy's pick "swipe" A): a pulled row lifts its
// side onto a hatched tray and the commands for that side land on it. The pull
// itself is watched in a browser, where the springs really run; these tests
// cover what a release means, which is where the rules live: one command
// showing is armed and fires in one move, two leave the line open for a tap,
// and an open line goes away on a tap or when a list moves.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { POP_PEEL_FOLD } from '@homeup/core';
import { stubModule } from './stub-module';

const pans: Record<string, (event: unknown, success?: boolean) => void>[] = [];
vi.mock('react-native-gesture-handler', async () => {
  const { View } = await import('react-native');
  const build = (seen?: typeof pans) => {
    const made: Record<string, (event: unknown, success?: boolean) => void> = {};
    const proxy: Record<string, unknown> = new Proxy(
      {},
      {
        get(_t, key: string) {
          return (...args: unknown[]) => {
            if (key.startsWith('on') && typeof args[0] === 'function') {
              made[key] = args[0] as (event: unknown, success?: boolean) => void;
              if (seen && !seen.includes(made)) seen.push(made);
            }
            return proxy;
          };
        },
      }
    );
    return proxy;
  };
  return stubModule(
    {
      GestureHandlerRootView: View,
      GestureDetector: ({ children }: { children: React.ReactNode }) => <>{children}</>,
      Gesture: { Pan: () => build(pans), Tap: () => build(), LongPress: () => build(), Native: () => build(), Race: () => build(), Simultaneous: () => build(), Exclusive: () => build() },
    },
    { capitalised: 'chain' }
  );
});

const { PopLiftHost, PopRowFrameContext, SwipeActions, Text, ThemeProvider, closeOpenPeelLine } = await import('@homeup/ui');

// A Pop row sticker: the peel only belongs to a row drawn as one (the Tasks
// and Home rows), which is what the frame says.
const FRAME = { left: 0, right: 0, band: null, ink: '#161616', sticker: undefined };

afterEach(cleanup);
beforeEach(() => {
  pans.length = 0;
});

function Row({ log, label = 'Row' }: { log: string[]; label?: string }) {
  return (
    <ThemeProvider themeId="pop-day">
      <PopRowFrameContext.Provider value={FRAME}>
      <SwipeActions
        onSwipeRight={() => log.push('right')}
        onSwipeLeft={() => log.push('left')}
        rightLine={[
          // Not 'done': Done is stamped first, on the UI thread, which these tests do not run.
          { label: 'Done', onPress: () => log.push('done'), kind: 'mine' },
          { label: 'Mine', onPress: () => log.push('mine'), kind: 'mine' },
        ]}
        leftLine={[
          { label: 'Tomorrow', onPress: () => log.push('tomorrow'), kind: 'tomorrow' },
          { label: 'Later', onPress: () => log.push('later'), kind: 'more' },
        ]}
      >
        <Text>{label}</Text>
      </SwipeActions>
      </PopRowFrameContext.Provider>
    </ThemeProvider>
  );
}

/** A pull of `px` and the finger off. The row's own pan is the first one. */
const pull = async (px: number, { at = 0, velocityX = 0, success = true } = {}) => {
  const pan = pans[at];
  expect(pan?.onEnd).toBeTypeOf('function');
  await act(async () => {
    pan.onStart?.({ translationX: 0, velocityX: 0 });
    pan.onUpdate?.({ translationX: px, velocityX });
    pan.onEnd?.({ translationX: px, velocityX }, success);
  });
};

/** How far the finger goes for the first command to arm, or for the second to have landed. */
const forCommands = (n: 1 | 2) => (n === 1 ? POP_PEEL_FOLD.armPx : POP_PEEL_FOLD.showPx + POP_PEEL_FOLD.nextPx) + 1;

describe("Pop's peel swipe", () => {
  it('fires the first command in one move while only that one shows', async () => {
    const log: string[] = [];
    render(<Row log={log} />);
    await pull(forCommands(1));
    expect(log).toEqual(['done']);
  });

  it('leaves the line open once the second command lands, and takes a tap on it', async () => {
    const log: string[] = [];
    const r = render(<Row log={log} />);
    await pull(forCommands(2));
    expect(log).toEqual([]);
    expect(r.container.textContent).toContain('Mine');
    await act(async () => {
      fireEvent.click(r.getByLabelText('Mine'));
    });
    expect(log).toEqual(['mine']);
  });

  it('pulls the other way for the other side', async () => {
    const log: string[] = [];
    render(<Row log={log} />);
    await pull(-forCommands(1));
    expect(log).toEqual(['tomorrow']);
  });

  it('does nothing for a pull too short to land a command', async () => {
    const log: string[] = [];
    render(<Row log={log} />);
    await pull(POP_PEEL_FOLD.showPx - 8);
    expect(log).toEqual([]);
  });

  it('does nothing while the first command shows but has not armed, however fast the finger moves (HOUP-1163)', async () => {
    const log: string[] = [];
    render(<Row log={log} />);
    await pull(-(POP_PEEL_FOLD.armPx - 4));
    await pull(-40, { velocityX: -2500 });
    await pull(POP_PEEL_FOLD.armPx - 4, { velocityX: 2500 });
    expect(log).toEqual([]);
  });

  it('does nothing when the system takes the touch away, and opens no line (HOUP-1163)', async () => {
    const log: string[] = [];
    const r = render(<Row log={log} />);
    await pull(-forCommands(1), { success: false });
    await pull(-forCommands(2), { success: false });
    expect(log).toEqual([]);
    expect(r.queryByLabelText('Close the commands')).toBeNull();
  });

  it('puts an open line away when a tap lands on the row, and the tap does nothing else', async () => {
    const log: string[] = [];
    const r = render(<Row log={log} />);
    await pull(forCommands(2));
    await act(async () => {
      fireEvent.click(r.getByLabelText('Close the commands'));
    });
    expect(log).toEqual([]);
    expect(r.container.textContent).not.toContain('Mine');
  });

  it('puts an open line away when the list under it moves', async () => {
    const log: string[] = [];
    const r = render(<Row log={log} />);
    await pull(forCommands(2));
    expect(r.container.textContent).toContain('Mine');
    await act(async () => {
      closeOpenPeelLine();
    });
    expect(r.container.textContent).not.toContain('Mine');
  });

  it('puts an open line away when a touch lands anywhere else on the page, and the touch does nothing else', async () => {
    const log: string[] = [];
    const r = render(
      <>
        <Row log={log} />
        <PopLiftHost />
      </>
    );
    await pull(forCommands(2));
    // The page round the row is covered while the line is open (the row's place is measured first).
    await act(async () => {
      await new Promise((go) => setTimeout(go, 30));
    });
    const catches = r.getAllByTestId('pop-peel-catch');
    expect(catches).toHaveLength(4);
    await act(async () => {
      fireEvent.touchStart(catches[0], { touches: [{ pageX: 5, pageY: 5 }], changedTouches: [{ pageX: 5, pageY: 5 }] });
      fireEvent.mouseDown(catches[0], { button: 0 });
    });
    expect(log).toEqual([]);
    expect(r.container.textContent).not.toContain('Mine');
    expect(r.queryAllByTestId('pop-peel-catch')).toHaveLength(0);
  });
});
