// @vitest-environment jsdom
// HOUP-1191: the Calendar page (core useCalendarPage), once for web and phone.
import { observable, type Observable } from '@legendapp/state';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupEvent, HouseholdTask } from '../../types';

type Table = 'events' | 'tasks' | 'viewings' | 'homes' | 'agents' | 'costs';
const state = vi.hoisted(() => ({ stores: {} as Record<string, unknown>, empty: undefined as unknown, off: new Set<string>(), loaded: true, entries: [] as object[] }));
const pick = (table: Table) => (groupId?: string) => (groupId ? state.stores[table] : state.empty);
vi.mock('../../data/stores', () => ({ groupEvents$: pick('events'), householdTasks$: pick('tasks'), appointments$: pick('viewings'), apartments$: pick('homes'), agents$: pick('agents'), costItems$: pick('costs') }));
vi.mock('../../data/create-group-store', async (original) => ({ ...(await original<object>()), useReconnectSync: () => {} }));
vi.mock('../../data/use-store-loaded', () => ({ useStoreLoaded: () => state.loaded }));
vi.mock('../../slots/calendar', async (original) => ({ ...(await original<object>()), useCalendarEntries: () => state.entries }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: (id: string) => !state.off.has(id), server: () => true, enabled: new Set(['calendar', 'household', 'health']) }) }));

const { useCalendarPage } = await import('./use-calendar-page');

const store = (table: Table) => state.stores[table] as Observable<Record<string, object>>;
const put = (table: Table, row: { id: string }) => store(table)[row.id].set({ deleted: false, group_id: 'g', ...row });
const row = (table: Table, id: string) => (store(table).peek() as Record<string, Record<string, unknown>>)[id];
const day = new Date(2027, 0, 9);
const days = [day];
const event = (id: string, hour: number, over: object = {}) =>
  ({ id, title: id, starts_at: new Date(2027, 0, 9, hour).toISOString(), ends_at: new Date(2027, 0, 9, hour + 1).toISOString(), is_all_day: false, category: 'general', location: null, created_by: 'me', visibility: 'group', ...over }) as unknown as GroupEvent;
const task = { id: 't', title: 'Pay rent', due_date: '2027-01-09', done: false, template_key: null, created_by: 'me' } as unknown as HouseholdTask;
const api = {
  status: vi.fn(async () => ({ connected: true })),
  events: vi.fn(async () => [event('pulled', 12)]),
} as never;
const openHref = vi.fn();
const mount = () => renderHook(() => useCalendarPage({ group: { id: 'g' }, currentUserId: 'me', loading: false, exitMs: 0, api, days, openHref })).result;

beforeEach(() => {
  for (const t of ['events', 'tasks', 'viewings', 'homes', 'agents', 'costs'] as const) state.stores[t] = observable({});
  state.empty = observable({});
  state.off = new Set();
  state.loaded = true;
  state.entries = [];
  put('events', event('Dinner', 18));
  put('tasks', task);
  put('homes', { id: 'flat', address: '1 High St' } as never);
  put('viewings', { id: 'v', apartment_id: 'flat', scheduled_at: new Date(2027, 0, 9, 10).toISOString(), status: 'scheduled' } as never);
});

describe('useCalendarPage', () => {
  it("puts every kind on the day's agenda, pulled Google events once they land", async () => {
    const page = mount();
    expect(page.current.ready).toBe(true);
    await waitFor(() => expect(page.current.calendarEvents).toHaveLength(1));
    expect(page.current.agendaOn(day).map((i) => i.kind).sort()).toEqual(['appointment', 'calendarEvent', 'event', 'task']);
    expect(page.current.dayHasItems(day)).toBe(true);
    expect(page.current.dayHasItems(new Date(2027, 0, 10))).toBe(false);
  });

  it("shows a module's entry in place of the open to-do it stands for", () => {
    const visit = { ...task, id: 'visit', title: 'Dentist, 9:30', template_key: 'health-reminder:c1:visit:2027-01-09' };
    put('tasks', visit as never);
    state.entries = [{ key: 'health-c1', moduleId: 'health', date: '2027-01-09', time: '09:30', title: 'Dentist', href: '/health?open=c1', category: 'medical', standsFor: visit.template_key }];
    const page = mount();
    expect(page.current.tasks.map((t) => t.id)).toEqual(['t']);
    expect(page.current.agendaOn(day).map((i) => i.key).filter((k) => /c1/.test(k))).toHaveLength(1);
    // The grids draw it as an event that opens the check, not the event sheet.
    const drawn = page.current.groupEvents.find((e) => e.id === 'health-c1')!;
    expect(drawn).toMatchObject({ category: 'medical', is_all_day: false, starts_at: new Date(2027, 0, 9, 9, 30).toISOString() });
    act(() => page.current.openEvent(drawn));
    expect(openHref).toHaveBeenCalledWith('/health?open=c1');
    expect(page.current.eventSheet.shown).toBe(false);
    act(() => put('tasks', { ...visit, done: true } as never));
    expect(page.current.tasks.map((t) => t.id).sort()).toEqual(['t', 'visit']);
  });

  it('reads nothing from a feature that is off', () => {
    state.off = new Set(['calendar.tasks', 'calendar.viewings', 'calendar.google-events']);
    const page = mount();
    expect(page.current).toMatchObject({ tasks: [], appointments: [], apartments: [], calendarEvents: [] });
    expect(page.current.agendaOn(day).map((i) => i.kind)).toEqual(['event']);
  });

  it('opens a new event in the slot, and an old one with its own time', () => {
    const page = mount();
    act(() => page.current.chooser.show(new Date(2027, 0, 9, 7, 45)));
    expect(page.current.chooser.open).toBe(true);
    act(() => page.current.chooser.newEvent());
    expect(page.current.chooser.open).toBe(false);
    expect(page.current.eventSheet).toMatchObject({ open: true, event: undefined, date: '2027-01-09', time: '07:45' });
    const first = page.current.eventSheet.key;
    act(() => page.current.openEvent(event('Dinner', 18)));
    expect(page.current.eventSheet).toMatchObject({ event: { id: 'Dinner' }, date: undefined, time: undefined });
    expect(page.current.eventSheet.key).not.toBe(first);
  });

  it('skips the chooser when an event is the only thing to add', () => {
    state.off = new Set(['calendar.tasks', 'calendar.viewings']);
    const page = mount();
    act(() => page.current.chooser.show(new Date(2027, 0, 9, 7)));
    expect(page.current.chooser.open).toBe(false);
    expect(page.current.eventSheet).toMatchObject({ open: true, time: '07:00' });
  });

  it('saves and removes through the sheets, the Budget line with its event', () => {
    const page = mount();
    act(() => page.current.openEvent(event('Dinner', 18)));
    act(() => page.current.eventSheet.save({ ...event('Dinner', 18), title: 'Late dinner', group_id: 'g' }, 4_000));
    const cost = row('events', 'Dinner').cost_item_id as string;
    expect(row('events', 'Dinner').title).toBe('Late dinner');
    expect(row('costs', cost)).toMatchObject({ amount: 4_000 });
    act(() => page.current.openEvent(row('events', 'Dinner') as never));
    expect(page.current.eventSheet.costCents).toBe(4_000);
    act(() => page.current.eventSheet.remove('Dinner'));
    expect(page.current.eventSheet.open).toBe(false);
    expect([row('events', 'Dinner').deleted, row('costs', cost).deleted]).toEqual([true, true]);

    act(() => page.current.openTask(task));
    act(() => page.current.taskSheet.remove('t'));
    expect(row('tasks', 't').deleted).toBe(true);
  });

  it('waits for what it reads', () => {
    state.loaded = false;
    for (const t of ['events', 'tasks', 'viewings'] as const) state.stores[t] = observable({});
    expect(mount().current.ready).toBe(false);
  });
});
