// HOUP-964 guard: a row at rest builds only a few Reanimated hooks. A swiping row used to build about
// 33 of them as it mounted (its swipe, peel, well and hold values and styles), on every row of every
// list, though only the row under the finger ever moves. Those now live in the app's swipe lane
// (packages/ui swipe-lane.tsx) and a row borrows them while it is touched.
//
// This counts the hooks each extra row builds, under each kind of swipe (plain, Pop's peel with its
// hold lift, Graphite's well with its tray), with a ListItem inside as the lists draw it. Raise a
// limit only with a reason on the ticket: the cost of a row is paid on every row of every page.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const built = { n: 0 };
vi.mock('react-native-reanimated', async () => {
  const React = await import('react');
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, (...a: unknown[]) => unknown>;
  const { stubModule } = await import('./stub-module');
  // Counted once, when the component that calls it mounts.
  const counted =
    (name: string) =>
    (...args: unknown[]) => {
      React.useState(() => {
        built.n++;
        return 0;
      });
      return stub[name](...args);
    };
  return stubModule(
    {
      ...stub,
      useSharedValue: counted('useSharedValue'),
      useAnimatedStyle: counted('useAnimatedStyle'),
      useAnimatedReaction: counted('useAnimatedReaction'),
      useAnimatedProps: counted('useAnimatedProps'),
      useDerivedValue: counted('useDerivedValue'),
    },
    { capitalised: 'chain' }
  );
});

const { ListItem, ListItemContent, ListItemTitle, PopRowFrameContext, SwipeActions, Text, ThemeProvider } = await import('@homeup/ui');
const { View } = await import('react-native');

afterEach(cleanup);

// What is left on a resting row: its press (two values) and the nudge the rows round a stamped one
// get (a value and a style); a Pop sticker's face adds its sink box (a value and three styles).
// Before HOUP-964 these were 39, 43 and 39.

const CFG = { bg: 'bg-success/15', activeBg: 'bg-success', icon: <Text>icon</Text>, label: 'Done' };
const FRAME = { left: 0, right: 0, band: null, ink: '#161616', sticker: undefined };
const ACTS = [
  { key: 'done', label: 'Done', kind: 'done' as const, onPress: () => {} },
  { key: 'tomorrow', label: 'Tomorrow', kind: 'tomorrow' as const, onPress: () => {} },
  { key: 'more', label: 'More', kind: 'more' as const, onPress: () => {} },
];

function Row({ i }: { i: number }) {
  return (
    <SwipeActions
      onSwipeRight={() => {}}
      onSwipeLeft={() => {}}
      right={CFG}
      left={{ ...CFG, label: 'Later' }}
      onLongPress={() => {}}
      rightLine={[
        { label: 'Done', kind: 'done', onPress: () => {} },
        { label: 'Mine', kind: 'mine', onPress: () => {} },
      ]}
      leftLine={[
        { label: 'Tomorrow', kind: 'tomorrow', onPress: () => {} },
        { label: 'Later', kind: 'more', onPress: () => {} },
      ]}
      liftActs={ACTS}
      liftId={`row-${i}`}
    >
      <ListItem onPress={() => {}}>
        <ListItemContent>
          <ListItemTitle>{`Row ${i}`}</ListItemTitle>
        </ListItemContent>
      </ListItem>
    </SwipeActions>
  );
}

function List({ themeId, rows, framed }: { themeId: 'ember-day' | 'pop-day' | 'graphite'; rows: number; framed: boolean }) {
  const list = (
    <View>
      {Array.from({ length: rows }, (_, i) => (
        <Row key={i} i={i} />
      ))}
    </View>
  );
  return <ThemeProvider themeId={themeId}>{framed ? <PopRowFrameContext.Provider value={FRAME}>{list}</PopRowFrameContext.Provider> : list}</ThemeProvider>;
}

/** Hooks built by `rows` rows, less those of one row: what each further row costs. */
function perRow(themeId: 'ember-day' | 'pop-day' | 'graphite', framed: boolean): number {
  const count = (rows: number) => {
    built.n = 0;
    act(() => void render(<List themeId={themeId} rows={rows} framed={framed} />));
    const n = built.n;
    cleanup();
    return n;
  };
  const one = count(1);
  const eleven = count(11);
  return (eleven - one) / 10;
}

describe('a resting swipe row (HOUP-964)', () => {
  it.each([
    ['a plain row', 'ember-day', false, 4],
    ["Pop's peel row with its hold lift", 'pop-day', true, 8],
    ["Graphite's well row with its tray", 'graphite', false, 4],
  ] as const)('%s builds at most a few Reanimated hooks', (_name, themeId, framed, limit) => {
    expect(perRow(themeId, framed)).toBeLessThanOrEqual(limit);
  });
});
