// HOUP-716: while the app idles after launch, the tab bar's pages and the
// recent ones open in the background, one per step, so a first visit finds
// its page mounted. A page opened in the background mounts at once
// (DeferredScene), not after a slide that never comes.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Keyboard, Text } from 'react-native';
import { WARM_TABS, type Section } from '@homeup/core';

const prefetch = vi.fn();
const container = { isReady: () => false, getCurrentRoute: () => undefined };
vi.mock('expo-router', () => ({ router: { prefetch: (href: string) => prefetch(href) }, useNavigationContainerRef: () => container }));
// Motion on, so a tapped first visit waits for its slide.
vi.mock('@homeup/ui', async (actual) => ({ ...(await actual<typeof import('@homeup/ui')>()), useStillMotion: () => false }));

const { appIdle, useTabWarmup, resetTabWarmup, noteTouch } = await import('../components/nav/tab-warmup');
const { DeferredScene } = await import('../components/nav/deferred-scene');

const section = (id: string) => ({ id, basePath: `/${id}` }) as Section;

function WarmOn({ current, pathname }: { current: string; pathname?: string }) {
  useTabWarmup({
    bar: [section('home'), section('tasks'), section('groceries')],
    recent: [section('costs')],
    current: section(current),
    pathname: pathname ?? `/${current}`,
    ready: true,
  });
  return null;
}

function Warm(props: { pathname?: string; ready?: boolean }) {
  useTabWarmup({
    bar: [section('home'), section('tasks'), section('groceries')],
    recent: [section('costs')],
    current: section('home'),
    pathname: props.pathname ?? '/home',
    ready: props.ready ?? true,
  });
  return null;
}

afterEach(() => {
  cleanup();
  resetTabWarmup();
  prefetch.mockReset();
  vi.useRealTimers();
});

describe('tab warmup', () => {
  it('opens the bar pages, then the recent ones, one per step after the start delay', async () => {
    vi.useFakeTimers();
    render(<Warm />);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.startAfterMs - 1));
    expect(prefetch).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1 + WARM_TABS.stepMs * 3 + 50));
    expect(prefetch.mock.calls.map((c) => c[0])).toEqual(['/tasks', '/groceries', '/costs']);
  });

  it('waits for a household and never warms from a detail screen', async () => {
    vi.useFakeTimers();
    const view = render(<Warm ready={false} />);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.startAfterMs * 3));
    expect(prefetch).not.toHaveBeenCalled();
    view.rerender(<Warm ready pathname="/checklists/abc" />);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.startAfterMs + WARM_TABS.stepMs * 3));
    expect(prefetch).not.toHaveBeenCalled();
  });
});

describe('tab warmup and touches', () => {
  it('opens nothing while a finger is down, nor until the screen has been untouched a while', async () => {
    vi.useFakeTimers();
    render(<Warm />);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.startAfterMs - 100));
    noteTouch(true);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.idleMs * 2));
    expect(prefetch).not.toHaveBeenCalled();
    noteTouch(false);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.idleMs - 100));
    expect(prefetch).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(WARM_TABS.stepMs + 100));
    expect(prefetch.mock.calls.map((c) => c[0])).toEqual(['/tasks']);
  });

  it('stops counting a finger as down once its touch has gone quiet for long (a lost end event)', async () => {
    vi.useFakeTimers();
    render(<Warm />);
    noteTouch(true);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.touchHoldMaxMs - 500));
    expect(prefetch).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(WARM_TABS.stepMs));
    expect(prefetch.mock.calls.map((c) => c[0])).toEqual(['/tasks']);
  });

  it('waits a step when the last one held the JS thread (its timer came back late)', async () => {
    vi.useFakeTimers();
    render(<Warm />);
    // The clock jumps without the timer firing on time: the JS thread was busy.
    vi.setSystemTime(Date.now() + WARM_TABS.startAfterMs + 900);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.startAfterMs));
    expect(prefetch).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(WARM_TABS.stepMs));
    expect(prefetch.mock.calls.map((c) => c[0])).toEqual(['/tasks']);
  });
});

describe('tab warmup and tab switches', () => {
  it('opens nothing while a tab switch is still moving', async () => {
    vi.useFakeTimers();
    const view = render(<WarmOn current="home" />);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.startAfterMs - 100));
    // A tab switch just before the first step: Home -> Tasks.
    view.rerender(<WarmOn current="tasks" />);
    await act(async () => vi.advanceTimersByTime(200));
    expect(prefetch).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1500));
    expect(prefetch.mock.calls[0]?.[0]).toBe('/groceries');
  });

  it('does not count a detail screen as its section being open', async () => {
    vi.useFakeTimers();
    const view = render(<WarmOn current="groceries" pathname="/groceries/shelf-life" />);
    view.rerender(<WarmOn current="home" pathname="/home" />);
    await act(async () => vi.advanceTimersByTime(WARM_TABS.startAfterMs + 3000));
    expect(prefetch.mock.calls.map((c) => c[0])).toContain('/groceries');
  });
});

describe('DeferredScene', () => {
  const nav = (focused: boolean) => ({ addListener: () => () => {}, isFocused: () => focused });

  it('mounts a page opened in the background at once', () => {
    // The first scene is the app's opening page; the next ones are later visits.
    render(<DeferredScene navigation={nav(true)}><Text>home</Text></DeferredScene>);
    const view = render(<DeferredScene navigation={nav(false)}><Text>warm</Text></DeferredScene>);
    expect(view.queryByText('warm')).not.toBeNull();
  });

  it('still holds a tapped first visit until its slide lands', () => {
    // The app's opening page first, so the next scene is a later visit.
    render(<DeferredScene navigation={nav(true)}><Text>home</Text></DeferredScene>);
    const view = render(<DeferredScene navigation={nav(true)}><Text>tapped</Text></DeferredScene>);
    expect(view.queryByText('tapped')).toBeNull();
  });
});

describe('background work', () => {
  it('waits for touches and for the keyboard (HOUP-1118)', () => {
    vi.useFakeTimers();
    expect(appIdle()).toBe(true);
    noteTouch(true);
    noteTouch(false);
    expect(appIdle()).toBe(false);
    vi.advanceTimersByTime(WARM_TABS.idleMs);
    expect(appIdle()).toBe(true);
    const typing = vi.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    expect(appIdle()).toBe(false);
    typing.mockRestore();
  });
});
