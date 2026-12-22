// HOUP-1018: the shadow under a Pop sticker (shown in the bounce past rest
// after a release) is not a native view at rest. It mounts once the sticker is
// first pressed and then stays; a sticker whose press runs only on the UI
// thread (eagerUnder) draws it from the start.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Text } from 'react-native';

// Reactions run after each commit and when a test moves a press (as the UI thread would).
const reactions = vi.hoisted(() => new Set<() => void>());
vi.mock('react-native-reanimated', async () => {
  const React = await import('react');
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const extra: Record<string, unknown> = {
    useAnimatedReaction: (prepare: () => unknown, react: (now: unknown, was: unknown) => void) => {
      const was = React.useRef<unknown>(null);
      const run = React.useRef(() => {});
      run.current = () => {
        const now = prepare();
        react(now, was.current);
        was.current = now;
      };
      React.useEffect(() => {
        const tick = () => run.current();
        reactions.add(tick);
        tick();
        return () => void reactions.delete(tick);
      }, []);
    },
    runOnJS: (fn: (...a: unknown[]) => unknown) => fn,
  };
  return new Proxy(stub, { get: (t, k) => (typeof k === 'string' && k in extra ? extra[k] : Reflect.get(t, k)) });
});

const { PopSinkBox, ThemeProvider, touchLayersMounted } = await import('@homeup/ui');
type Press = import('@homeup/ui').PopPress;

const STICKER = { borderWidth: 2.5, borderColor: '#161616', borderRadius: 18, backgroundColor: '#FFE566', boxShadow: '3px 4px 0px 0px #161616' } as const;

function fakePress(): Press {
  return {
    sink: { value: 0 } as Press['sink'],
    pulled: { value: 0 } as Press['pulled'],
    pressIn: () => {},
    pressOut: () => {},
    letGo: () => {},
  };
}

function move(press: Press, to: number) {
  act(() => {
    press.sink.value = to;
    for (const tick of reactions) tick();
  });
}

afterEach(cleanup);

function mount(press: Press, eager = false) {
  const r = render(
    <ThemeProvider themeId="pop-day">
      <PopSinkBox press={press} testID="face" style={STICKER} eagerUnder={eager}>
        <Text>Row</Text>
      </PopSinkBox>
    </ThemeProvider>,
  );
  const face = r.getByTestId('face');
  return { r, face, wrapper: face.parentElement! };
}

describe('the shadow under a Pop sticker', () => {
  it('is not drawn at rest, mounts once pressed, and stays, with the face kept', () => {
    const press = fakePress();
    const { face, wrapper } = mount(press);
    // The drop, then the face.
    expect(wrapper.children).toHaveLength(2);
    // HOUP-1031: the shadow is a touch layer, so the screen budget test sees it if it ever mounts at rest.
    expect(touchLayersMounted()).toBe(0);
    move(press, 0.4);
    expect(touchLayersMounted()).toBe(1);
    // The drop, the shadow under the sticker, then the same face.
    expect(wrapper.children).toHaveLength(3);
    expect(wrapper.children[2]).toBe(face);
    const under = wrapper.children[1] as HTMLElement;
    expect(getComputedStyle(under).backgroundColor).toBe('rgb(22, 22, 22)');
    move(press, 0);
    expect(wrapper.children).toHaveLength(3);
  });

  it('is drawn from the start for a sticker whose press runs on the UI thread', () => {
    const { wrapper } = mount(fakePress(), true);
    expect(wrapper.children).toHaveLength(3);
  });
});
