// HOUP-1129, HOUP-1130: a file held on the Documents page. Let go in place it
// opens its menu, over a folder it flies in and is filed, and with the folders
// off the screen they come up as a dock. The gesture's own callbacks and the
// frame loop are driven here by hand, with the page and the layer over the app
// drawn for real.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackHandler, Keyboard } from 'react-native';
import { act, screen, waitFor } from '@testing-library/react';
import type { ThemeId } from '@homeup/core';
import { stubModule } from './stub-module';
import { ME } from './screen-state';
import type { AppToastOptions } from '@homeup/core';

type Call = (...args: unknown[]) => unknown;
const hand = vi.hoisted(() => ({ pan: {} as Record<string, (...args: unknown[]) => unknown>, touch: {} as Record<string, (...args: unknown[]) => unknown>, frame: null as null | ((info: { timeSincePreviousFrame: number }) => void), still: false, passed: [] as unknown[], styles: new Set<() => object>(), wrote: new Set<object>(), read: new Set<object>() }));

vi.mock('react-native-gesture-handler', async () => {
  const { View } = await import('react-native');
  const build = (made: Record<string, Call>) => {
    const proxy: Record<string, unknown> = new Proxy({}, {
      get: (_t, key: string) => (...args: unknown[]) => {
        if (key.startsWith('on') && typeof args[0] === 'function') made[key] = args[0] as Call;
        if (key === 'activateAfterLongPress') hand.pan = made;
        // The touches over a folder that is held open.
        if (key === 'manualActivation') hand.touch = made;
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
    // Which values were set and read, and every style on the page, so a test can ask if a set value reaches a style.
    useSharedValue: (initial: unknown) => React.useState(() => {
      let value = initial;
      const box = { get value() { hand.read.add(box); return value; }, set value(next) { hand.wrote.add(box); value = next; }, get: () => box.value, set: (next: unknown) => void (box.value = next) };
      return box;
    })[0],
    useAnimatedStyle: (fn: () => object) => {
      React.useEffect(() => {
        hand.styles.add(fn);
        return () => void hand.styles.delete(fn);
      });
      return fn();
    },
    setGestureState: (...args: unknown[]) => void hand.passed.push(args),
    useFrameCallback: (fn: NonNullable<typeof hand.frame>) => {
      hand.frame = fn;
      return { setActive: () => {} };
    },
  })
);

// A phone's window: jsdom has none.
const PHONE = { width: 392, height: 800 };
Object.defineProperty(document.documentElement, 'clientWidth', { value: PHONE.width });
Object.defineProperty(document.documentElement, 'clientHeight', { value: PHONE.height });

const { renderScreen } = await import('./render-screen');
const { lookInside, setAppToast } = await import('@homeup/core');
const { LIST_STUB } = await import('./flash-list-stub');
const { CarryHost, ThemeProvider, flyInto, flyBackOut } = await import('@homeup/ui');
const { carryStage, carryStore, peekStage } = await import('@homeup/ui/src/lib/carry-stage');
const { default: Documents } = await import('../app/(tabs)/documents/index');

let redraw = () => {};
const Page = () => {
  const [, draw] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => void (redraw = draw), []);
  return (
    <>
      <Documents />
      <CarryHost />
    </>
  );
};
const file = (id: string, title: string) => ({ id, title, filename: `${id}.pdf`, doc_type: 'vehicle', source: 'upload', storage_path: `g/${id}.pdf`, uploaded_by: ME, mime_type: 'application/pdf' });
const folder = (id: string, name: string, parent_id: string | null = null) => ({ id, name, parent_id, created_by: ME });
const open = (folders: object[], themeId?: ThemeId) => renderScreen(themeId ? () => <ThemeProvider themeId={themeId}><Page /></ThemeProvider> : Page, { tables: { documents: [file('rego', 'Rego'), file('service', 'Service log')], document_folders: folders as never }, modules: ['household', 'documents'] });

// Back on the phone asks the listeners newest first, until one takes it.
const backs: (() => boolean | null | undefined)[] = [];
BackHandler.addEventListener = ((_: string, fn: (typeof backs)[number]) => {
  backs.push(fn);
  return { remove: () => void backs.splice(backs.indexOf(fn), 1) };
}) as typeof BackHandler.addEventListener;
const back = () => [...backs].reverse().some((fn) => fn() === true);

const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const event = (x: number, y: number) => ({ handlerTag: 7, absoluteX: x, absoluteY: y, translationX: 0, translationY: 0 });
async function hold(x: number, y: number, ms = 120) {
  act(() => void hand.pan.onBegin(event(x, y)));
  await wait(ms);
  act(() => void hand.pan.onStart(event(x, y)));
}
const move = (x: number, y: number) => act(() => void hand.pan.onUpdate({ ...event(x, y), translationX: 200, translationY: 200 }));
const frames = (n: number) => act(() => { for (let i = 0; i < n; i += 1) hand.frame?.({ timeSincePreviousFrame: 16 }); });
const letGo = () => act(() => void hand.pan.onFinalize({}, true));

// Rows: Folders label, one pair of cards, Files label, then the files.
const rowY = (index: number) => LIST_STUB.head - LIST_STUB.scrolled + index * LIST_STUB.row + 30;
const names = () => carryStore.session()?.dock?.targets.map((f) => f.name);

beforeEach(() => {
  LIST_STUB.scrolled = 0;
  LIST_STUB.cells = true;
  hand.frame = null;
  hand.still = false;
  hand.passed = [];
});
let page: Awaited<ReturnType<typeof open>> | null = null;
afterEach(() => page?.unmount());

describe('a file held on the Documents page', () => {
  it('opens its menu when it is let go in place, with the likely folder in it', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    expect(carryStore.session()?.items.map((f) => f.title)).toHaveLength(1);
    letGo();
    expect(screen.getByText('Move to Car')).toBeTruthy();
    frames(60);
    expect(carryStore.session()).toBeNull();
    // Once the places at the top are gone, the menu's own is left.
    expect(screen.getByText('Share')).toBeTruthy();
  });

  it('flies into the folder card it is let go over, and is filed there', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    expect(page.text()).toContain('Car');
    await hold(60, rowY(3));
    // The page's own folders are in view, so no dock comes up.
    expect(carryStore.session()?.dock).toBeNull();
    const title = carryStore.session()!.items[0].title;
    move(60, rowY(1) + 12);
    frames(3);
    letGo();
    // The count waits for the file.
    expect(page.text()).toContain('CarEmpty');
    frames(60);
    await wait(450);
    expect(carryStore.session()).toBeNull();
    expect(page.text()).toContain('Car1 document');
    await waitFor(() => expect(page!.text()).not.toContain(title));
  });

  // A busy phone draws the first frame of a carry after the finger is gone (seen on the emulator, Dec 23).
  it('files it where a quick finger let go, before the first frame of the carry', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    move(60, rowY(1) + 12);
    letGo();
    frames(60);
    await wait(450);
    expect(page.text()).toContain('Car1 document');
  });

  it('closes the gap over the row it left', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    const { title } = carryStore.session()!.items[0];
    /** The file's name: in its row, and on the card in hand. */
    const all = () => [...document.querySelectorAll('*')].filter((el) => el.children.length === 0 && el.textContent === title).length;
    move(60, rowY(1) + 12);
    frames(3);
    letGo();
    // The file is on its way in, and its row still shows while the rows under it close up.
    expect(all()).toBe(2);
    frames(60);
    await waitFor(() => expect(all()).toBe(0));
  });

  // The card is the slice's own: only what is in the row pales, or a hole opens in the card.
  it('pales the row and leaves its card whole', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')], 'pop-day');
    await hold(60, rowY(3));
    const { title } = carryStore.session()!.items[0];
    // From the file's name out: Pop's card draws a hard shadow, so that is the box to look for.
    const boxes: string[] = [];
    const name = [...document.querySelectorAll<HTMLElement>('*')].find((el) => el.children.length === 0 && el.textContent === title)!;
    for (let el: HTMLElement | null = name; el; el = el.parentElement) {
      const kind = [el.style.opacity === '0.28' && 'pale', el.style.boxShadow.startsWith('5px') && 'card'].filter(Boolean).join(' ');
      if (kind) boxes.push(kind);
    }
    expect(boxes).toEqual(['pale', 'card']);
  });

  // The value that pales a row is set as React draws it. Android can apply React's own update after
  // that, with the old value, so the row sends its style once more when that update is on the screen.
  it('sends the row again after it pales and after it comes back', async () => {
    const queued: (() => void)[] = [];
    const later = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((fn) => queued.push(() => fn(0)));
    /** Runs what waits for a frame, and counts the values it set that a style on the page reads. */
    const redrawn = () => {
      hand.wrote.clear();
      while (queued.length) queued.shift()!();
      hand.read.clear();
      hand.styles.forEach((style) => style());
      return [...hand.wrote].filter((value) => hand.read.has(value)).length;
    };
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    redrawn();
    await hold(60, rowY(3));
    expect(redrawn()).toBeGreaterThanOrEqual(1);
    letGo();
    frames(60);
    expect(carryStore.session()).toBeNull();
    expect(redrawn()).toBeGreaterThanOrEqual(1);
    later.mockRestore();
  });

  it('brings the folders up as a dock when they are off the screen, the likely one first', async () => {
    page = await open([folder('home', 'Home'), folder('tax', 'Tax'), folder('car', 'Car'), folder('old', 'Old cars', 'car')]);
    LIST_STUB.scrolled = 420;
    await hold(60, rowY(4));
    expect(names()).toEqual(['Car', 'Home', 'Tax']);
    // Rest on the likely folder: the ones in it take the dock over.
    const { width, height } = PHONE;
    move((width - 4) / 2 - 54, height - 50);
    frames(45);
    expect(names()).toEqual(['Car', 'Old cars']);
    move(width / 2, 300);
    frames(3);
    letGo();
    frames(60);
    expect(carryStore.session()).toBeNull();
    expect(page.text()).toContain('Rego');
  });

  it('carries every ticked file at once', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    letGo();
    frames(60);
    act(() => screen.getByText('Select').click());
    await wait(20);
    // The menu's Select ticked the held one.
    const held = page.text().indexOf('Rego') < page.text().indexOf('Service log') ? 'Service log' : 'Rego';
    act(() => screen.getByText(held).click());
    await hold(60, rowY(3));
    expect(carryStore.session()?.items.map((f) => f.title).sort()).toEqual(['Rego', 'Service log']);
    letGo();
    frames(60);
  });

  it('shows a move that no finger made, and its Undo, on the same way', async () => {
    page = await open([folder('car', 'Car')]);
    let landed: Promise<void> | null = null;
    act(() => { landed = flyInto(['store:rego'], 'car'); });
    expect(landed).not.toBeNull();
    frames(60);
    await act(async () => { await landed; });
    await wait(450);
    act(() => flyBackOut(['store:rego'], 'car'));
    expect(carryStore.session()).toBeNull();
    await wait(80);
    expect(carryStore.session()?.items[0].title).toBe('Rego');
    frames(60);
    await wait(450);
    expect(carryStore.session()).toBeNull();
    // Off the screen there is nothing to show, so the page moves it its own way.
    LIST_STUB.scrolled = 420;
    act(() => { landed = flyInto(['store:rego'], 'car'); });
    expect(landed).toBeNull();
  });

  it('does nothing for a hold on a label', async () => {
    page = await open([folder('tax', 'Tax')]);
    await hold(60, rowY(2), 400);
    expect(carryStore.session()).toBeNull();
    // The list's gesture let the touch go, so the page's own presses and its scroll keep it.
    expect(hand.passed).toHaveLength(1);
    expect(hand.passed[0]).toEqual([7, 1]);
    letGo();
  });

  // The tab bar steps out of the dock's way, and only a file let go used to bring it back.
  describe('the tab bar comes back', () => {
    const many = [folder('home', 'Home'), folder('tax', 'Tax'), folder('car', 'Car')];
    const away = () => carryStage().barAway.value;
    async function carryToDock() {
      page = await open(many);
      LIST_STUB.scrolled = 420;
      await hold(60, rowY(4));
      expect(names()).toEqual(['Car', 'Home', 'Tax']);
      expect(away()).toBe(1);
    }

    it('with motion off, when the file drops at once', async () => {
      hand.still = true;
      await carryToDock();
      move(PHONE.width / 2, PHONE.height - 50);
      frames(3);
      letGo();
      expect(carryStore.session()).toBeNull();
      expect(away()).toBe(0);
    });

    it('as the dock goes, before the page draws again', async () => {
      await carryToDock();
      const { dockAway } = carryStage();
      expect(dockAway.value).toBe(0);
      move(PHONE.width / 2, 300);
      frames(3);
      // Both are on their way at once: the dock does not wait for React to take it out.
      act(() => {
        hand.pan.onFinalize({}, true);
        expect([dockAway.value, away()]).toEqual([1, 0]);
      });
      frames(60);
      // The next dock comes up from the start.
      await wait(800);
      await hold(60, rowY(4));
      expect(carryStore.session()?.dock).toBeTruthy();
      expect(dockAway.value).toBe(0);
      letGo();
      frames(60);
    });

    it('and the dock goes, when the file is let go just as another dock opens', async () => {
      await carryToDock();
      const { dockAway } = carryStage();
      const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
      scope.IS_REACT_ACT_ENVIRONMENT = false;
      try {
        // Told as soon as the new dock is on the screen, before React runs its effects.
        const drawn = new Promise<void>((resolve) => {
          const eye = new MutationObserver(() => {
            if (!document.body.textContent?.includes('Inner folder')) return;
            eye.disconnect();
            hand.pan.onFinalize({}, true);
            resolve();
          });
          eye.observe(document.body, { childList: true, subtree: true });
        });
        const session = carryStore.session()!;
        carryStore.setSession({ ...session, dock: { ...session.dock!, key: 'another', targets: [{ ...session.dock!.targets[0], id: 'inner', name: 'Inner folder' }] } });
        await drawn;
        await new Promise((r) => setTimeout(r, 100));
        expect(carryStore.session()?.dock).toBeNull();
        expect([dockAway.value, away()]).toEqual([1, 0]);
      } finally {
        scope.IS_REACT_ACT_ENVIRONMENT = true;
      }
      frames(60);
    });

    it('when the page closes with a file in hand', async () => {
      await carryToDock();
      page!.unmount();
      page = null;
      expect(carryStore.session()).toBeNull();
      expect(away()).toBe(0);
    });

    it('when a new hold starts before the last one is home', async () => {
      await carryToDock();
      move(PHONE.width / 2, 300);
      frames(3);
      letGo();
      const before = carryStore.session()?.id;
      LIST_STUB.scrolled = 0;
      await hold(60, rowY(4));
      expect(carryStore.session()?.id).not.toBe(before);
      expect(away()).toBe(0);
      letGo();
      frames(60);
    });
  });

  it('puts the file back on Back, and leaves the page where it is', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    move(60, rowY(1) + 12);
    frames(3);
    let taken = false;
    act(() => { taken = back(); });
    expect(taken).toBe(true);
    // The finger is still down over a folder: letting go there files nothing now.
    letGo();
    frames(60);
    expect(carryStore.session()).toBeNull();
    expect(page.text()).not.toContain('Car1 document');
    expect(back()).toBe(false);
  });

  it('takes Back before the page does, also when the page listened again after the lift', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    const pages = vi.fn(() => true);
    const added = BackHandler.addEventListener('hardwareBackPress', pages);
    act(() => redraw());
    await wait(90);
    act(() => void back());
    expect(pages).not.toHaveBeenCalled();
    added.remove();
    letGo();
    frames(60);
    expect(carryStore.session()).toBeNull();
  });

  it('closes the keyboard when a folder opens in the dock', async () => {
    const dismiss = vi.spyOn(Keyboard, 'dismiss');
    page = await open([folder('car', 'Car'), folder('old', 'Old cars', 'car'), folder('tax', 'Tax')]);
    // The page's own folders are in view, so the lift brings no dock.
    await hold(60, rowY(3));
    expect(carryStore.session()?.dock).toBeNull();
    expect(dismiss).not.toHaveBeenCalled();
    move(60, rowY(1) + 12);
    frames(45);
    expect(names()).toEqual(['Car', 'Old cars']);
    expect(dismiss).toHaveBeenCalledTimes(1);
    letGo();
    frames(60);
    await wait(450);
  });

  it('drops on the folders where they are now, when the page changes under a carried file', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    // Somebody else adds folders: these cards are one row lower.
    LIST_STUB.scrolled = -LIST_STUB.row;
    act(() => redraw());
    await wait(90);
    move(60, rowY(1) + 12);
    frames(3);
    letGo();
    frames(60);
    await wait(450);
    expect(page.text()).toContain('Car1 document');
  });

  it('opens a file for a screen reader, whose tap has no press before it', async () => {
    page = await open([]);
    const before = page.text();
    // A press that turned into a scroll leaves nothing behind for it.
    const row = screen.getByText('Rego');
    act(() => { row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); });
    await wait(420);
    act(() => { document.dispatchEvent(new Event('selectionchange')); row.dispatchEvent(new MouseEvent('dragstart', { bubbles: true })); });
    await wait(200);
    act(() => row.click());
    await wait(20);
    expect(page.text().length).toBeGreaterThan(before.length);
  });

  it('keeps the ticks when another file is carried', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    letGo();
    frames(60);
    act(() => screen.getByText('Select').click());
    await wait(20);
    expect(page.text()).toContain('1 selected');
    await hold(60, rowY(4));
    expect(carryStore.session()?.items).toHaveLength(1);
    move(60, rowY(1) + 12);
    frames(3);
    letGo();
    frames(60);
    await wait(450);
    expect(page.text()).toContain('Car1 document');
    expect(page.text()).toContain('1 selected');
  });
});

describe('a pinned file (HOUP-1138)', () => {
  it('leads the page, opens its details on a tap and its menu on a hold', async () => {
    const pinned = { ...file('licence', 'Licence'), folder_id: 'car', pinned_at: '2026-12-01T00:00:00Z' };
    page = await renderScreen(Page, { tables: { documents: [file('rego', 'Rego'), pinned], document_folders: [folder('tax', 'Tax'), folder('car', 'Car')] as never }, modules: ['household', 'documents'] });
    expect(page.text().indexOf('Pinned')).toBeLessThan(page.text().indexOf('Folders'));
    // Rows: Pinned label, the pins, Folders label, one pair of cards, Files label, one file.
    await hold(60, rowY(1));
    expect(carryStore.session()).toBeNull();
    letGo();
    expect(screen.getByText('Unpin')).toBeTruthy();
    act(() => screen.getByLabelText('Licence, pinned').click());
    expect(screen.getByText('licence.pdf')).toBeTruthy();
  });
});

describe('the places at the top (HOUP-1136)', () => {
  const places = () => carryStore.session()?.strip?.places.map((p) => p.id);
  /** Lifts the first file, carries it down the page and then over a tile. */
  async function dropOn(id: string) {
    await hold(60, rowY(3));
    move(200, 500);
    frames(3);
    const tile = carryStore.session()!.strip!.places.find((p) => p.id === `s:${id}`)!;
    move(tile.x + tile.w / 2, tile.y + tile.h / 2 + 12);
    frames(3);
    letGo();
  }

  const said: { text: string; undo?: () => void }[] = [];
  beforeEach(() => {
    said.length = 0;
    const say = (text: string, o?: AppToastOptions) => said.push({ text, undo: o?.action?.run });
    setAppToast({ message: say, success: say, error: say });
  });
  afterEach(() => setAppToast(null));

  it('show what works for the file, and Bin takes it off the list with an Undo', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(60, rowY(3));
    expect(places()).toEqual(['s:share', 's:remind', 's:justMe', 's:bin']);
    const { title } = carryStore.session()!.items[0];
    letGo();
    frames(60);
    await dropOn('bin');
    // Its row closes while the card is still on its way.
    expect(carryStore.session()?.strip?.away).toBe(true);
    frames(30);
    await wait(450);
    expect(carryStore.session()).toBeNull();
    expect(page.text()).not.toContain(title);
    expect(said.map((t) => t.text)).toEqual(['Deleted']);
    act(() => said[0].undo!());
    expect(page.text()).toContain(title);
  });
});

describe('a folder held on the Documents page (HOUP-1135)', () => {
  const RIGHT = 280;
  const car = () => renderScreen(Page, { tables: { documents: [{ ...file('rego', 'Rego'), folder_id: 'car', created_at: '2026-01-01T00:00:00Z' }, { ...file('service', 'Service log'), folder_id: 'old', created_at: '2026-02-01T00:00:00Z' }], document_folders: [folder('tax', 'Tax'), folder('car', 'Car'), folder('old', 'Old cars', 'car')] as never }, modules: ['household', 'documents'] });
  const files = () => lookInside.session()!.fan.to;
  const touches = (x: number, y: number) => ({ numberOfTouches: 1, allTouches: [{ absoluteX: x, absoluteY: y }] });
  const down = (x: number, y: number) => act(() => void hand.touch.onTouchesDown(touches(x, y)));
  const slide = (x: number, y: number) => act(() => void hand.touch.onTouchesMove(touches(x, y)));
  const up = () => act(() => void hand.touch.onTouchesUp(touches(0, 0)));
  const tap = (x: number, y: number) => { down(x, y); up(); };
  /** Held and let go in place: the files wait. */
  const openCar = async () => {
    page = await car();
    await hold(60, rowY(1));
    letGo();
    expect(lookInside.session()).toMatchObject({ waits: true, away: null });
  };

  it('fans out its newest files, and they stay when the finger lifts', async () => {
    page = await car();
    expect(page.text()).not.toContain('Service log');
    await hold(60, rowY(1));
    // What is in the folders inside counts too, the newest first.
    expect(lookInside.session()?.items.map((f) => f.title)).toEqual(['Service log', 'Rego']);
    letGo();
    await wait(700);
    expect(page.text()).toContain('Service log');
    expect(carryStore.session()).toBeNull();
    // A tap beside them folds them back in.
    tap(380, 780);
    expect(lookInside.session()?.away).toBe('back');
    await wait(700);
    expect(page.text()).not.toContain('Service log');
    expect(page.text()).toContain('Tax');
  });

  it('opens the file the finger slides onto and lets go over, and never takes the folder along', async () => {
    page = await car();
    await hold(60, rowY(1));
    move(files()[0].x, files()[0].y);
    expect(peekStage().under.value).toBe(0);
    move(files()[1].x, files()[1].y);
    expect(peekStage().under.value).toBe(1);
    expect(carryStore.session()).toBeNull();
    letGo();
    expect(lookInside.session()?.away).toBe('back');
    // The sheet of the file that was under the finger.
    expect(screen.getByLabelText('Open Rego')).toBeTruthy();
  });

  it('a finger that comes back off the files opens nothing', async () => {
    page = await car();
    await hold(60, rowY(1));
    move(files()[0].x, files()[0].y);
    move(380, 780);
    expect(peekStage().under.value).toBeNull();
    letGo();
    expect(lookInside.session()).toMatchObject({ waits: true, away: null });
    expect(screen.queryByLabelText(/^Open /)).toBeNull();
  });

  it('a tap opens a file, or the folder', async () => {
    await openCar();
    tap(files()[0].x, files()[0].y);
    expect(screen.getByLabelText('Open Service log')).toBeTruthy();
    page!.unmount();
    await openCar();
    const { card } = lookInside.session()!;
    // Its foot: the first file lies over its top edge.
    tap(card.x + 4, card.y + card.h - 8);
    await wait(700);
    expect(page!.text()).toContain('Old cars');
    expect(page!.text()).not.toContain('Tax');
  });

  it('a file is taken out by a drag or a hold, and goes into another folder', async () => {
    for (const how of ['drag', 'hold']) {
      await openCar();
      const at = files()[1];
      down(at.x, at.y);
      if (how === 'drag') slide(at.x, at.y - 20);
      else await wait(450);
      expect(lookInside.session()).toMatchObject({ away: 'back', out: 'store:rego' });
      expect(carryStore.session()!.items.map((f) => f.title)).toEqual(['Rego']);
      // It lifts from where it lay in the fan. Its own folder does not take it.
      expect(carryStage().homes.value[0]).toMatchObject({ x: at.x, y: at.y });
      expect(carryStore.session()!.page.map((f) => f.id)).toEqual(['tax']);
      const tax = carryStore.session()!.page[0].card;
      // The fan is long gone, and the finger still has the file.
      await wait(700);
      expect(lookInside.session()).toBeNull();
      slide(tax.x + 60, tax.y + 40);
      frames(3);
      up();
      frames(60);
      await wait(450);
      expect(carryStore.session()).toBeNull();
      expect(page!.text()).toContain('Tax1 document');
      page!.unmount();
    }
  });

  it('a file that is let go over nothing flies back into its folder', async () => {
    await openCar();
    down(files()[0].x, files()[0].y);
    slide(200, 700);
    frames(3);
    up();
    expect(carryStage().taking.value).toBe('p:car');
    frames(60);
    await wait(450);
    expect(carryStore.session()).toBeNull();
    expect(page!.text()).toContain('Car2 documents');
  });

  it('a file that is held and let go in place goes back, not into the folder behind it', async () => {
    // Two rows of cards: the fan of a folder in the second row lies over the first.
    page = await renderScreen(Page, { tables: { documents: [{ ...file('rego', 'Rego'), folder_id: 'f3' }], document_folders: ['f1', 'f2', 'f3', 'f4'].map((id) => folder(id, id.toUpperCase())) as never }, modules: ['household', 'documents'] });
    await hold(60, rowY(2));
    letGo();
    expect(lookInside.session()?.target.id).toBe('f3');
    const at = files()[0];
    down(at.x, at.y);
    await wait(450);
    expect(carryStore.session()?.items.map((f) => f.title)).toEqual(['Rego']);
    frames(5);
    up();
    expect(carryStage().taking.value).toBe('p:f3');
    frames(60);
    await wait(450);
    expect(page.text()).toContain('F31 document');
  });

  it('a touch that the phone takes away puts the file back, and leaves nothing over the page', async () => {
    await openCar();
    down(files()[0].x, files()[0].y);
    slide(60, rowY(1) + 12);
    act(() => void hand.touch.onTouchesCancelled(touches(0, 0)));
    expect(carryStage().taking.value).toBe('p:car');
    frames(60);
    await wait(700);
    expect(carryStore.session()).toBeNull();
    // A second quick tap, on a view that is already on its way out, starts nothing.
    const late = hand.touch;
    act(() => void late.onTouchesDown(touches(60, 60)));
    expect(hand.touch).toBe(late);
  });

  it('with ticked files in the hand, each goes home to its own row', async () => {
    page = await renderScreen(Page, { tables: { documents: [{ ...file('rego', 'Rego'), folder_id: 'car' }, file('service', 'Service log')], document_folders: [folder('tax', 'Tax'), folder('car', 'Car')] as never }, modules: ['household', 'documents'] });
    await hold(60, rowY(3));
    letGo();
    frames(60);
    act(() => screen.getByText('Select').click());
    await wait(20);
    await hold(60, rowY(1));
    letGo();
    // In select mode a tap on a file ticks it.
    tap(files()[0].x, files()[0].y);
    expect(page.text()).toContain('2 selected');
    await wait(700);
    await hold(60, rowY(1));
    letGo();
    const { picture } = lookInside.session()!;
    down(files()[0].x, files()[0].y);
    slide(200, 700);
    expect(carryStore.session()!.items.map((f) => f.title)).toEqual(['Rego', 'Service log']);
    expect(carryStage().homes.value[0]).toMatchObject({ x: picture.x + picture.w / 2, y: picture.y + picture.h / 2 });
    up();
    frames(60);
    expect(page.text()).toContain('2 selected');
  });

  it('opens a file with motion turned off', async () => {
    hand.still = true;
    page = await car();
    await hold(60, rowY(1));
    move(files()[0].x, files()[0].y);
    letGo();
    expect(lookInside.session()).toBeNull();
    expect(screen.getByLabelText('Open Service log')).toBeTruthy();
  });

  it('Back closes it', async () => {
    await openCar();
    act(() => void expect(back()).toBe(true));
    expect(lookInside.session()?.away).toBe('back');
  });

  it('is carried itself by a drag while it is open, into another folder', async () => {
    page = await open([folder('tax', 'Tax'), folder('car', 'Car')]);
    await hold(RIGHT, rowY(1));
    expect(lookInside.session()?.target.id).toBe('tax');
    expect(page.text()).toContain('Empty');
    letGo();
    const { card } = lookInside.session()!;
    down(card.x + 20, card.y + 20);
    slide(60, rowY(1) + 12);
    expect(lookInside.session()?.away).toBe('taken');
    const session = carryStore.session()!;
    expect(session.items.map((f) => f.title)).toEqual(['Tax']);
    // Not into itself, and the places at the top are for files.
    expect(session.page.map((f) => f.id)).toEqual(['car']);
    expect(session.strip).toBeNull();
    frames(3);
    expect(page.text()).toContain('TaxEmpty');
    up();
    // Its card stays until it is in: the page must not move under the folder it flies to.
    frames(3);
    expect(page.text()).toContain('TaxEmpty');
    frames(60);
    await wait(450);
    expect(page.text()).not.toContain('TaxEmpty');
    expect(carryStore.session()).toBeNull();
  });
});
