import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLookInsideStore, LOOK_INSIDE, peekFan, peekPartAt, peekPose } from './look-inside';

const picture = { x: 40, y: 500, w: 38, h: 31 };
const screen = { width: 390, top: 40 };

describe('the fan (HOUP-1135)', () => {
  it('stands over the folder, each card one step higher and kept on the screen', () => {
    const { from, to } = peekFan(picture, 4, screen);
    expect(from).toEqual({ x: 59, y: 515.5 });
    expect(to.map((c) => c.y)).toEqual([469, 417, 365, 313]);
    for (const { x } of to) expect(x - LOOK_INSIDE.card.width / 2).toBeGreaterThan(0);
    expect(to.map((c) => c.lean)).toEqual([-2.2, 1.6, -1.2, 2]);
  });

  it('goes under a folder that has no room above it', () => {
    const { to } = peekFan({ ...picture, y: 190 }, 4, screen);
    expect(to[0].y).toBe(190 + 31 + 18 + 23);
    // One card fits above the same folder.
    expect(peekFan({ ...picture, y: 190 }, 1, screen).to[0].y).toBeLessThan(190);
  });

  it('a card starts small in the folder and ends in its place', () => {
    const { from, to } = peekFan(picture, 1, screen);
    expect(peekPose(from, to[0], 0)).toEqual({ x: from.x, y: from.y, lean: expect.closeTo(0), scale: 0.2, opacity: 0 });
    expect(peekPose(from, to[0], 1)).toMatchObject({ y: to[0].y, lean: to[0].lean, scale: 1, opacity: 1 });
  });
});

describe('what is under the finger', () => {
  it('is a card of the fan before the target under it, with no gap between the cards', () => {
    // Under the target, where the first card lies over the foot of it.
    const { to } = peekFan({ ...picture, y: 190 }, 3, screen);
    const card = { x: picture.x - 10, y: 180, w: 170, h: 100 };
    expect(peekPartAt(to, card, to[0].x, to[0].y)).toBe(0);
    expect(peekPartAt(to, card, to[0].x, to[0].y + LOOK_INSIDE.step / 2 + 1)).toBe(1);
    expect(peekPartAt(to, card, to[2].x, to[2].y + LOOK_INSIDE.step)).toBeNull();
    expect(peekPartAt(to, card, card.x + 2, 184)).toBe('target');
    expect(peekPartAt([], card, to[0].x, 182)).toBe('target');
  });
});

describe('the store', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('folds back in before it goes, once', () => {
    const store = createLookInsideStore();
    const open = () => store.open({ target: { id: 'car', picture: () => null }, key: 'folder:car', picture, card: picture, items: [], line: '1 document', fan: peekFan(picture, 1, screen) });
    expect(store.close()).toBe(false);
    open();
    expect(store.close()).toBe(true);
    expect(store.close()).toBe(false);
    expect(store.session()?.away).toBe('back');
    // Held again before the last one was gone: it stays.
    open();
    vi.advanceTimersByTime(LOOK_INSIDE.goneMs);
    expect(store.session()?.away).toBeNull();
    store.close('taken');
    expect(store.session()?.away).toBe('taken');
    vi.advanceTimersByTime(LOOK_INSIDE.goneMs);
    expect(store.session()).toBeNull();
  });
  it('waits once the finger is up, until it closes', () => {
    const store = createLookInsideStore();
    store.wait();
    expect(store.session()).toBeNull();
    store.open({ target: { id: 'car', picture: () => null }, key: 'folder:car', picture, card: picture, items: [], line: '', fan: peekFan(picture, 1, screen) });
    store.wait();
    vi.advanceTimersByTime(60_000);
    expect(store.session()).toMatchObject({ waits: true, away: null });
    store.close('back', 'doc:1');
    expect(store.session()).toMatchObject({ waits: false, away: 'back', out: 'doc:1' });
    store.wait();
    expect(store.session()?.waits).toBe(false);
  });
});
