// The Pop press (Hearth 8.2) on the real components, on react-native-web:
// a sticker that sinks is a drop layer under a face, a pressed row drives the
// sticker around it, a scroll or swipe that takes the touch lets it go, and
// Home renders in Pop by day and at night with every kind of row.
import * as React from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { Text } from 'react-native';
import {
  Button,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemTitle,
  PopPressContext,
  PopPressable,
  PopSinkBox,
  SegmentedControl,
  StickerPressable,
  usePopPress,
  ThemeProvider,
  popPressDown,
  popPressEnd,
  popPressLetGo,
  popPressRest,
  popPressUp,
  type PopPress,
} from '@homeup/ui';
import type { ThemeId } from '@homeup/core';
import { SettingsTabBar } from '@/features/settings/settings-tab-bar';
import { renderScreen } from './render-screen';
import { ME, OTHER } from './screen-state';
import { nullRow, row } from './rows';

const TODAY = '2026-11-10';
const NOW = new Date(`${TODAY}T10:00:00`);

const EVERY_MODULE = [
  'household', 'calendar', 'checklists', 'documents', 'groceries', 'recipes', 'meals', 'costs', 'setup',
  'search', 'shopper', 'rewards', 'occasions', 'bins', 'home-care', 'money-insights', 'assistant',
];

const STICKER = { borderWidth: 2.5, borderColor: '#161616', borderRadius: 999, backgroundColor: '#FFE566', boxShadow: '3px 4px 0px 0px #161616' } as const;

/** A press that records what drives it. */
function fakePress(): PopPress & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    sink: { value: 0 } as PopPress['sink'],
    pulled: { value: 0 } as PopPress['pulled'],
    pressIn: () => calls.push('in'),
    pressOut: () => calls.push('out'),
    letGo: () => calls.push('letGo'),
  };
}

const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
// react-native-web waits 50 ms before it calls a press in, and holds a press for at least 130 ms.
const PRESSED_BY = 120;
const RELEASED_BY = 250;

/**
 * A touch that a scroller or a swipe takes away. react-native-web's responder
 * reads the first changed touch of the event, so the event carries one.
 */
function takeTouch(el: Element) {
  const touch = { identifier: 0, force: 0, clientX: 0, clientY: 0, pageX: 0, pageY: 0, target: el };
  fireEvent.touchCancel(el, { changedTouches: [touch] });
}

afterEach(cleanup);

function inPop(node: React.ReactNode, themeId: ThemeId = 'pop-day') {
  return render(<ThemeProvider themeId={themeId}>{node}</ThemeProvider>);
}

describe('a sticker that sinks', () => {
  it('draws its drop and its face as two layers under its label, and still presses', () => {
    const onPress = vi.fn();
    const r = inPop(
      <PopPressable accessibilityRole="button" onPress={onPress} style={STICKER}>
        <Text>Save</Text>
      </PopPressable>,
    );
    const button = r.getByRole('button');
    // The drop, the face, then the label. The shadow under the sticker for the bounce past rest mounts only while a press moves (HOUP-1018).
    expect(button.children).toHaveLength(3);
    expect(button.children[2].textContent).toBe('Save');
    // At rest nothing under the face takes a native view of its own.
    expect([...button.children].filter((c) => (c as HTMLElement).style.opacity === '0')).toHaveLength(0);
    // Neither layer takes a touch.
    expect((button.children[0] as HTMLElement).style.pointerEvents || getComputedStyle(button.children[0]).pointerEvents).toBe('none');
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    r.unmount();
  });

  it('is a plain Pressable outside Pop', () => {
    const r = render(
      <PopPressable accessibilityRole="button" style={STICKER}>
        <Text>Save</Text>
      </PopPressable>,
    );
    expect(r.getByRole('button').children).toHaveLength(1);
    r.unmount();
  });

  it('keeps the same element when its shadow comes and goes, so nothing inside remounts', () => {
    const tree = (flat: boolean) => (
      <ThemeProvider themeId="pop-day">
        <PopPressable accessibilityRole="button" style={flat ? { ...STICKER, boxShadow: 'none' } : STICKER}>
          <Text>Save</Text>
        </PopPressable>
      </ThemeProvider>
    );
    const r = render(tree(false));
    const before = r.getByRole('button');
    const label = before.children[2];
    r.rerender(tree(true));
    const after = r.getByRole('button');
    expect(after).toBe(before);
    expect(after.children).toHaveLength(1);
    expect(after.children[0]).toBe(label);
    r.unmount();
  });

  it.each(['marker-day', 'marker-night'] as const)('a %s button sinks onto its drop through the shared press (theme kit press snap)', (themeId) => {
    const r = render(
      <ThemeProvider themeId={themeId}>
        <Button>Save</Button>
        <Button variant="outline">Later</Button>
      </ThemeProvider>,
    );
    // The drop and the face, then the label.
    for (const b of r.getAllByRole('button')) {
      expect(b.children).toHaveLength(3);
      // The face keeps the button's fill (the box itself is see-through once split).
      const face = getComputedStyle(b.children[1] as Element).backgroundColor;
      expect(face).not.toBe('');
      expect(face).not.toBe('transparent');
      expect(face).not.toBe('rgba(0, 0, 0, 0)');
    }
    r.unmount();
  });

  it('a Marker main button dims its face to 80% while sunk, as its active class did', () => {
    function Held() {
      const press = usePopPress(true);
      press.sink.value = 1;
      return (
        <StickerPressable accessibilityRole="button" press={press} pressedFill="rgba(10, 20, 30, 0.8)" style={{ borderWidth: 2, borderRadius: 14, backgroundColor: 'rgb(10, 20, 30)', boxShadow: '0px 4px 0 0 #161616' }}>
          <Text>Save</Text>
        </StickerPressable>
      );
    }
    const r = render(
      <ThemeProvider themeId="marker-day">
        <Held />
      </ThemeProvider>,
    );
    expect(getComputedStyle(r.getByRole('button').children[1] as Element).backgroundColor).toBe('rgba(10, 20, 30, 0.8)');
    // The drop behind the see-through face is hidden while sunk, or it would show through.
    expect(getComputedStyle(r.getByRole('button').children[0] as Element).opacity).toBe('0');
    r.unmount();
  });

  it('under Marker only a Button snaps: any other PopPressable stays a plain Pressable', () => {
    const r = render(
      <ThemeProvider themeId="marker-day">
        <PopPressable accessibilityRole="button" style={{ borderWidth: 2, borderRadius: 14, backgroundColor: '#fff', boxShadow: '3px 4px 0 0 #161616' }}>
          <Text>Tab</Text>
        </PopPressable>
      </ThemeProvider>,
    );
    expect(r.getByRole('button').children).toHaveLength(1);
    r.unmount();
  });

  it('an Ember button presses as Hearth does: no drop layers', () => {
    const r = render(
      <ThemeProvider themeId="ember-day">
        <Button>Save</Button>
      </ThemeProvider>,
    );
    expect(r.getByRole('button').children).toHaveLength(1);
    r.unmount();
  });

  it('a Pop button is one: lit it has a drop to sink onto, switched off it lies flat', () => {
    const tree = (disabled: boolean) => (
      <ThemeProvider themeId="pop-day">
        <Button disabled={disabled}>Save</Button>
      </ThemeProvider>
    );
    const r = render(tree(false));
    const button = r.getByRole('button');
    expect(button.children).toHaveLength(3);
    r.rerender(tree(true));
    expect(r.getByRole('button')).toBe(button);
    expect(button.children).toHaveLength(1);
    r.unmount();
  });

  it('a picked segment and an unpicked Settings tab sink like any sticker; a flat segment does not', () => {
    const r = render(
      <ThemeProvider themeId="pop-day">
        <SegmentedControl
          accessibilityLabel="Show"
          value="a"
          onChange={() => {}}
          options={[
            { value: 'a', label: 'All' },
            { value: 'b', label: 'Mine' },
            { value: 'c', label: 'Done' },
            { value: 'd', label: 'Later' },
            { value: 'e', label: 'Soon' },
          ]}
        />
        <SettingsTabBar active="you" onChange={() => {}} />
      </ThemeProvider>,
    );
    const [picked, flat] = r.getAllByRole('radio');
    expect(picked.children).toHaveLength(3);
    expect(flat.children.length).toBeLessThan(3);
    // The drop and the face, then its tile and its label.
    expect(r.getByRole('tab', { name: 'Tiles' }).children).toHaveLength(4);
    // The open tab sits pressed in with nothing to sink: no layers, so its own offset holds.
    const open = r.getByRole('tab', { name: 'You' });
    expect(open.children).toHaveLength(2);
    expect(getComputedStyle(open).transform).toContain('translateX(2px)');
    expect(getComputedStyle(open).borderTopLeftRadius).toBe('14px');
    r.unmount();
  });

  it('wrapped, it keeps one tree with or without a drop', () => {
    const tree = (flat: boolean) => (
      <ThemeProvider themeId="pop-day">
        <PopSinkBox press={null} testID="face" style={flat ? { ...STICKER, boxShadow: 'none' } : STICKER}>
          <Text>Row</Text>
        </PopSinkBox>
      </ThemeProvider>
    );
    const r = render(tree(false));
    const face = r.getByTestId('face');
    const wrapper = face.parentElement!;
    // The drop sits under the face.
    expect(wrapper.children).toHaveLength(2);
    expect(wrapper.children[1]).toBe(face);
    r.rerender(tree(true));
    expect(r.getByTestId('face')).toBe(face);
    expect(wrapper.children).toHaveLength(1);
    r.unmount();
  });
});

describe('a row inside a sticker that sinks', () => {
  const rowIn = (press: PopPress | null, props: React.ComponentProps<typeof ListItem> = {}) =>
    inPop(
      <PopPressContext.Provider value={press}>
        <ListItem testID="row" {...props}>
          <ListItemContent>
            <ListItemTitle>Mow the lawn</ListItemTitle>
          </ListItemContent>
        </ListItem>
      </PopPressContext.Provider>,
    );

  it('presses its sticker while it is pressed, and lets it go when the touch is taken', async () => {
    const press = fakePress();
    const r = rowIn(press, { onPress: () => {} });
    const el = r.getByTestId('row');
    fireEvent.mouseDown(el, { button: 0 });
    await wait(PRESSED_BY);
    expect(press.calls).toEqual(['in']);
    fireEvent.mouseUp(el, { button: 0 });
    await wait(RELEASED_BY);
    expect(press.calls).toEqual(['in', 'out']);
    // A scroll or a swipe that takes the touch: the sticker comes away with no bounce.
    takeTouch(el);
    expect(press.calls).toContain('letGo');
    r.unmount();
  });

  it('leaves the sticker alone when there is nothing to press', async () => {
    const press = fakePress();
    const r = rowIn(press);
    const el = r.getByTestId('row');
    fireEvent.mouseDown(el, { button: 0 });
    await wait(PRESSED_BY);
    fireEvent.mouseUp(el, { button: 0 });
    takeTouch(el);
    await wait(RELEASED_BY);
    expect(press.calls).toEqual([]);
    r.unmount();
  });

  it('keeps the press to itself: a row deeper in never sinks the sticker', async () => {
    const press = fakePress();
    const r = inPop(
      <PopPressContext.Provider value={press}>
        <ListItem onPress={() => {}}>
          <ListItem testID="inner" onPress={() => {}}>
            <ListItemContent>
              <ListItemTitle>In a picker</ListItemTitle>
            </ListItemContent>
          </ListItem>
        </ListItem>
      </PopPressContext.Provider>,
    );
    const inner = r.getByTestId('inner');
    fireEvent.mouseDown(inner, { button: 0 });
    await wait(PRESSED_BY);
    fireEvent.mouseUp(inner, { button: 0 });
    await wait(RELEASED_BY);
    expect(press.calls).toEqual([]);
    r.unmount();
  });

  it('a one-row card sinks as a whole: the row drives the card’s own press', async () => {
    const r = inPop(
      <ListGroup pressable testID="card">
        <ListItem testID="row" onPress={() => {}}>
          <ListItemContent>
            <ListItemTitle>Thai green curry</ListItemTitle>
          </ListItemContent>
        </ListItem>
      </ListGroup>,
    );
    // The wrapper keeps the place; the sticker's face holds the row.
    const outer = r.getByTestId('card');
    expect(outer.contains(r.getByTestId('row'))).toBe(true);
    expect(r.getByTestId('row').parentElement).not.toBe(outer);
    r.unmount();
  });
});

describe('the press, driven by a gesture', () => {
  // Plain boxes stand in for shared values: the animation stubs jump to their end.
  const box = () => ({ sink: { value: 0 }, pulled: { value: 0 } }) as unknown as Pick<PopPress, 'sink' | 'pulled'>;

  it('goes down and comes back up', () => {
    const { sink, pulled } = box();
    popPressDown(sink, pulled);
    expect(sink.value).toBe(1);
    popPressUp(sink, pulled);
    expect(sink.value).toBe(0);
    expect(pulled.value).toBe(0);
  });

  it('a pull lets a pressed sticker go and marks it, so the release after it does not bounce', () => {
    const { sink, pulled } = box();
    popPressDown(sink, pulled);
    popPressLetGo(sink, pulled);
    expect(sink.value).toBe(0);
    expect(pulled.value).toBe(1);
    popPressUp(sink, pulled);
    expect(pulled.value).toBe(0);
    // The next press starts clean.
    popPressRest(sink, pulled);
    expect(pulled.value).toBe(0);
  });

  it('ends a gesture as a tap, a press or a pull', () => {
    const { sink, pulled } = box();
    // A tap too quick to press: it dips and comes back.
    popPressEnd(sink, pulled, true);
    expect(sink.value).toBe(0);
    expect(pulled.value).toBe(0);
    // A real press, then release.
    sink.value = 1;
    popPressEnd(sink, pulled, true);
    expect(sink.value).toBe(0);
    // Something else took the touch.
    sink.value = 1;
    popPressEnd(sink, pulled, false);
    expect(sink.value).toBe(0);
    expect(pulled.value).toBe(1);
  });
});

describe('Home in Pop', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  it.each(['pop-day', 'pop-night'] as const)('%s renders the big card, the row stickers and Tonight', async (themeId) => {
    const { default: Home } = await import('../app/(tabs)/home/index');
    const PopHome = () => (
      <ThemeProvider themeId={themeId}>
        <Home />
      </ThemeProvider>
    );
    const recipe = row('recipes', { title: 'Thai green curry', created_by: ME });
    const r = await renderScreen(PopHome, {
      modules: EVERY_MODULE,
      tables: {
        household_tasks: [
          // Rows that swipe: today's (yellow), an overdue one (pink-red), one shared by two people.
          row('household_tasks', { title: 'Mow the lawn', due_date: TODAY, assigned_to: ME, assignees: [ME, OTHER] }),
          row('household_tasks', { title: 'Pay the plumber', due_date: '2026-11-08', assigned_to: OTHER }),
          nullRow('household_tasks', { title: 'Call the school', due_date: TODAY }),
        ],
        events: [row('events', { title: 'Dentist', category: 'appointment', starts_at: `${TODAY}T14:00:00`, created_by: ME })],
        occasions: [row('occasions', { title: 'Alex’s birthday', kind: 'birthday', date: TODAY, person_id: OTHER, repeats: true, created_by: ME })],
        recipes: [recipe],
        meal_plan_entries: [row('meal_plan_entries', { date: TODAY, slot: 'dinner', recipe_id: recipe.id, created_by: ME })],
      },
    });
    expect(r.errors).toEqual([]);
    const text = r.text();
    expect(text).toContain('Mow the lawn');
    expect(text).toContain('Pay the plumber');
    expect(text).toContain('Dentist');
    expect(text).toContain('Thai green curry');
    r.unmount();
  });
});
