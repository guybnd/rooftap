// The shared parts on a page that is not Documents (HOUP-1196): plants that are
// carried into rooms. The page brings its things, its targets, its tiles and its
// pictures; the parts bring the drag, the dock, the drop places and the look
// inside. Nothing here is a file or a folder. Web twin: apps/web
// components/ui/carry-any-page.test.tsx.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Text, View } from 'react-native';
import { act, render, screen } from '@testing-library/react';
import type { CarriedItem, CarryDock, DockTarget } from '@homeup/core';
import { stubModule } from './stub-module';

type Call = (...args: unknown[]) => unknown;
const hand = vi.hoisted(() => ({ pan: {} as Record<string, (...args: unknown[]) => unknown>, frame: null as null | ((info: { timeSincePreviousFrame: number }) => void), still: true }));

vi.mock('react-native-gesture-handler', async () => {
  const { View } = await import('react-native');
  const build = (made: Record<string, Call>) => {
    const proxy: Record<string, unknown> = new Proxy({}, {
      get: (_t, key: string) => (...args: unknown[]) => {
        if (key.startsWith('on') && typeof args[0] === 'function') made[key] = args[0] as Call;
        if (key === 'activateAfterLongPress') hand.pan = made;
        return proxy;
      },
    });
    return proxy;
  };
  const any = () => build({});
  return stubModule(
    { State: { FAILED: 1 }, GestureHandlerRootView: View, GestureDetector: ({ children }: { children: React.ReactNode }) => <>{children}</>, Gesture: { Pan: any, Tap: any, LongPress: any, Native: any, Race: any, Simultaneous: any, Exclusive: any } },
    { capitalised: 'chain' }
  );
});
vi.mock('react-native-reanimated', async () =>
  (await import('./reanimated-stub')).reanimatedStub({
    useReducedMotion: () => hand.still,
    useFrameCallback: (fn: NonNullable<typeof hand.frame>) => {
      hand.frame = fn;
      return { setActive: () => {} };
    },
  })
);
Object.defineProperty(document.documentElement, 'clientWidth', { value: 392 });
Object.defineProperty(document.documentElement, 'clientHeight', { value: 800 });

const { CarryArea, CarryHost, OpeningPicture, ScreenActiveProvider, SheetOfPaper, UndoListSheet, flyInto } = await import('@homeup/ui');
const { X } = await import('@homeup/ui/src/icons');

const box = (y: number) => ({ x: 16, y, w: 360, h: 60 });
const plant = (key: string): CarriedItem => ({ key, title: `The ${key}`, lead: <Text>leaf</Text>, sheet: (size) => <SheetOfPaper {...size} fill="green" line="black"><Text>{key}</Text></SheetOfPaper>, box: box(400) });
const room = (id: string): DockTarget => ({ id, name: `Room ${id}`, picture: ({ place, size, open }) => <OpeningPicture place={place} size={size} height={size} behind={<Text>frame</Text>} front={<Text>door</Text>} open={open} /> });
/** Null: the rooms are off the screen, so the dock comes up. */
let porch: ReturnType<typeof box> | null = null;
const source = {
  at: (_x: number, y: number) => (y >= 400 ? { item: 'fern' } : y >= 200 ? { target: 'porch', key: 'room porch' } : null),
  held: (key: string) => [key],
  item: plant,
  look: (id: string) => ({ target: room(id), items: [plant('moss')], line: '1 plant', card: { x: 16, y: 200, w: 170, h: 60 }, picture: { x: 20, y: 210, w: 40, h: 40 } }),
  page: () => ({ targets: porch ? [{ id: 'porch', card: porch, picture: { ...porch, w: 40, h: 40 } }] : [], around: porch }),
  dock: (): CarryDock => ({ key: 'rooms', targets: [room('attic'), room('porch')], bestId: 'attic', inner: false }),
  inside: () => null,
  onDrop: vi.fn(),
  tiles: () => [{ id: 'water', label: 'Water it', colour: 'blue' as const, Icon: X }],
  onTile: vi.fn(),
  onMenu: vi.fn(),
  onOpen: vi.fn(),
};
const head = Object.assign(() => null, { current: null }) as never;

const { lookInside } = await import('@homeup/core');
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const event = (x: number, y: number) => ({ handlerTag: 7, absoluteX: x, absoluteY: y, translationX: 0, translationY: 0 });
const hold = async (y: number) => {
  act(() => void hand.pan.onBegin(event(100, y)));
  await wait(120);
  act(() => void hand.pan.onStart(event(100, y)));
};
const move = (x: number, y: number) => act(() => void hand.pan.onUpdate({ ...event(x, y), translationX: 200, translationY: 200 }));
const frames = (n: number) => act(() => { for (let i = 0; i < n; i += 1) hand.frame?.({ timeSincePreviousFrame: 16 }); });
const letGo = () => act(() => void hand.pan.onFinalize({}, true));

describe('plants carried into rooms', () => {
  let page: ReturnType<typeof render>;
  beforeEach(() => {
    porch = box(200);
    for (const fn of [source.onOpen, source.onDrop, source.onTile, source.onMenu]) fn.mockReset();
    page = render(
      <>
        <CarryArea source={{ ...source, head }}>
          <View />
        </CarryArea>
        <CarryHost />
      </>
    );
  });
  afterEach(() => page.unmount());

  it('a plant goes into the room it is let go over', async () => {
    await hold(430);
    expect(screen.getByText('The fern')).toBeTruthy();
    move(100, 250);
    frames(20);
    letGo();
    expect(source.onDrop).toHaveBeenCalledWith(['fern'], 'porch', expect.any(Promise));
  });

  it('the rooms come up as a dock when they are off the screen', async () => {
    porch = null;
    await hold(430);
    expect(screen.getByText('Room attic')).toBeTruthy();
    expect(screen.getAllByText('door')).toHaveLength(2);
    letGo();
    expect(source.onMenu).toHaveBeenCalledWith('fern');
  });

  it("the page's own tile comes down, and a drop on it is the page's to do", async () => {
    await hold(430);
    expect(screen.getByText('Water it')).toBeTruthy();
    move(196, 700);
    frames(5);
    move(196, 90);
    frames(20);
    letGo();
    expect(source.onTile).toHaveBeenCalledWith(['fern'], 'water', expect.any(Promise));
  });

  it('a room that is held shows what is in it, and the page opens the one the finger lets go over', async () => {
    await hold(230);
    expect(screen.getByText('The moss')).toBeTruthy();
    const { x, y } = lookInside.session()!.fan.to[0];
    move(x, y);
    letGo();
    expect(source.onOpen).toHaveBeenCalledWith('moss');
    expect(source.onDrop).not.toHaveBeenCalled();
  });
});

it('a move with no finger flies on the page in sight, whichever was opened last', () => {
  porch = box(200);
  hand.still = false;
  const tabs = (shown: 'plants' | 'tools') => (
    <>
      <ScreenActiveProvider active={shown === 'plants'}><CarryArea source={{ ...source, head }}><View /></CarryArea></ScreenActiveProvider>
      <ScreenActiveProvider active={shown === 'tools'}><CarryArea source={{ ...source, item: () => null, head }}><View /></CarryArea></ScreenActiveProvider>
      <CarryHost />
    </>
  );
  const page = render(tabs('tools'));
  page.rerender(tabs('plants'));
  let flight: Promise<void> | null = null;
  act(() => void (flight = flyInto(['fern'], 'porch')));
  expect(flight).not.toBeNull();
  page.unmount();
  hand.still = true;
});

it('the Undo list takes any change', () => {
  const undo = vi.fn();
  const page = render(<UndoListSheet open title="Moved a plant" rows={[{ id: 'fern', title: 'Fern', meta: 'Moved to Porch', lead: <Text>leaf</Text>, undone: false }]} onUndo={undo} onClose={vi.fn()} />);
  expect(screen.getByText('Moved to Porch')).toBeTruthy();
  act(() => screen.getByText('Undo').click());
  expect(undo).toHaveBeenCalledWith('fern');
  page.unmount();
});
