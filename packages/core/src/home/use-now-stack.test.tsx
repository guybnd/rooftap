// @vitest-environment jsdom
// HOUP-1191: Home's card stack and the today bar over it, once for the phone and the web.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HeroItem } from '../hero';
import { TODAY_BAR_ALL_CLEAR, todayBarPickHoldMs } from '../today-bar';
import type { Checklist, ChecklistTaskItem } from '../types';
import { nextUpCard, nowCardWords, useNowStack } from './use-now-stack';

const today = '2026-10-19';
const now = new Date(2026, 9, 19, 9, 0);
const item = (id: string, over: Partial<HeroItem> = {}): HeroItem => ({
  id, type: 'task', ownerSection: 'household', title: id, dueDate: today, dueTime: null, overdue: false, done: false, assignedTo: null, sourceLabel: '',
  task: { id, title: id, done: false } as HeroItem['task'], ...over,
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useNowStack', () => {
  const items = [item('a'), item('b'), item('c'), item('d', { done: true })];
  const mount = (over: Partial<Parameters<typeof useNowStack>[0]> = {}) =>
    renderHook((p: Parameters<typeof useNowStack>[0]) => useNowStack(p), { initialProps: { items, today, now, on: true, ...over } });

  it('queues the open items and shows every one on the bar, done first', () => {
    const { result } = mount();
    expect(result.current.progress).toMatchObject({ left: 3, done: 1, total: 4 });
    expect(result.current.queue.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(result.current.bar).toMatchObject({ currentId: null, pickable: ['a', 'b', 'c'] });
    expect(result.current.bar.segments.map((s) => s.id)).toEqual(['d', 'a', 'b', 'c']);
    act(() => result.current.onTop('a', 0, 3));
    expect(result.current.bar.currentId).toBe('a');
  });

  it('a tap marks the card the stack heads for at once, and lets go when it never lands', () => {
    const { result } = mount();
    act(() => result.current.onTop('a', 0, 3));
    result.current.pager.current = { goTo: (id) => id, next: () => null, back: () => null };
    let to: string | null = null;
    act(() => void (to = result.current.bar.onPick('c')));
    expect([to, result.current.bar.currentId]).toEqual(['c', 'c']);
    act(() => void vi.advanceTimersByTime(todayBarPickHoldMs(0, 2) - 1));
    expect(result.current.bar.currentId).toBe('c');
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current.bar.currentId).toBe('a');
  });

  it('an older tap never lets go of a newer one, and a landed card keeps the mark', () => {
    const { result } = mount();
    act(() => result.current.onTop('a', 0, 3));
    result.current.pager.current = { goTo: (id) => id, next: () => null, back: () => null };
    act(() => void result.current.bar.onPick('b'));
    act(() => void vi.advanceTimersByTime(todayBarPickHoldMs(0, 1) - 10));
    act(() => void result.current.bar.onPick('c'));
    act(() => void vi.advanceTimersByTime(20));
    expect(result.current.bar.currentId).toBe('c');
    act(() => result.current.onTop('c', 2, 3));
    act(() => void vi.runAllTimers());
    expect(result.current.bar.currentId).toBe('c');
  });

  it('a refused move leaves the mark where it is', () => {
    const { result } = mount();
    act(() => result.current.onTop('a', 0, 3));
    result.current.pager.current = { goTo: () => null, next: () => null, back: () => null };
    let to: string | null = 'x';
    act(() => void (to = result.current.bar.onPick('b')));
    expect([to, result.current.bar.currentId]).toEqual([null, 'a']);
  });

  it('keeps the mark while a finished card leaves, and drops it when none is left', () => {
    const { result } = mount();
    act(() => result.current.onTop('a', 0, 3));
    act(() => result.current.onTop(null, 0, 2));
    expect(result.current.bar.currentId).toBe('a');
    act(() => result.current.onTop(null, 0, 0));
    expect(result.current.bar.currentId).toBeNull();
  });

  it('a day with nothing left is one full segment, and no card shows with the tile off', () => {
    const { result } = mount({ items: [item('d', { done: true })] });
    expect(result.current).toMatchObject({ allClear: true, queue: [], bar: { currentId: null, segments: [{ id: TODAY_BAR_ALL_CLEAR, state: 'done' }] } });
    expect(mount({ on: false }).result.current).toMatchObject({ queue: [], bar: { pickable: [] }, progress: { left: 3 } });
  });
});

describe('nowCardWords', () => {
  it('says the time and the countdown of a timed item, and none for an overdue one', () => {
    expect(nowCardWords(item('a', { dueTime: '09:30' }), now, null)).toMatchObject({ eyebrow: 'Now', eyebrowTone: 'warning', time: { text: '9:30 AM · in 30m', soon: true }, opens: true });
    expect(nowCardWords(item('a', { dueTime: '15:00' }), now, null).time).toEqual({ text: '3:00 PM · in 6h', soon: false });
    expect(nowCardWords(item('a', { dueTime: '09:30', overdue: true }), now, null)).toMatchObject({ eyebrow: 'Overdue', time: null });
  });

  it('picks the glyph by kind', () => {
    expect(nowCardWords(item('v', { type: 'appointment', task: undefined }), now, null).glyph).toBe('viewing');
    expect(nowCardWords(item('a'), now, null).glyph).toBe('section');
  });

  it('opens a dated checklist in place, unless checklists on to-dos are off', () => {
    const linked = item('a', { checklistHref: '/checklists/l', task: { id: 'a', linked_checklist_id: 'l' } as HeroItem['task'] });
    const lists = { byId: { l: { id: 'l' } as Checklist }, itemsById: { l: [{ id: 'i', is_done: true }, { id: 'j', is_done: false }] as unknown as ChecklistTaskItem[] } };
    expect(nowCardWords(linked, now, lists)).toMatchObject({ checklist: { id: 'l' }, progress: { done: 1, total: 2 } });
    expect(nowCardWords(linked, now, { byId: {}, itemsById: {} })).toMatchObject({ checklist: null, checklistItems: [], progress: null });
    expect(nowCardWords(linked, now, null)).toMatchObject({ checklist: null, progress: null });
  });

  it('the empty day\'s card names the next thing\'s day and has nothing to finish', () => {
    const next = item('a', { dueDate: '2026-10-20' });
    expect(nextUpCard({ title: 'a', onComplete: () => {}, footer: 'x' }, next, today)).toEqual({
      id: 'next:a', title: 'a', eyebrow: 'Next up', eyebrowTone: 'muted', meta: 'Tomorrow', onComplete: undefined, footer: undefined,
    });
  });
});
