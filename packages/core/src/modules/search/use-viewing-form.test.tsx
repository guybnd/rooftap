// @vitest-environment jsdom
// HOUP-1191: booking and editing a viewing, once for every form on web and
// phone. The calendar's web form dropped the length, and the phone wrote the
// whole row back over what somebody else had just changed.
import { observable, type Observable } from '@legendapp/state';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Appointment } from '../../types';

type Table = 'viewings' | 'homes' | 'agents';
const stores = vi.hoisted(() => ({}) as Record<Table, Observable<Record<string, never>>>);
const save = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../../data/stores', () => ({ appointments$: () => stores.viewings, apartments$: () => stores.homes, agents$: () => stores.agents }));
vi.mock('../../data/create-group-store', async (original) => ({ ...(await original<object>()), useReconnectSync: () => {} }));
vi.mock('../../use-user-setting', () => ({ useSaveSettings: () => ({ save }) }));

const { useViewingForm, useHomeViewing } = await import('./use-viewing-form');

const put = <T extends { id: string }>(table: Table, row: T) => (stores[table] as unknown as Observable<Record<string, object>>)[row.id].set({ deleted: false, group_id: 'g', ...row });
const rows = (table: Table) => Object.values((stores[table].peek() ?? {}) as Record<string, Record<string, unknown>>).filter((r) => !r.deleted);
const at = new Date(2027, 0, 9, 14, 30);
const viewing = { id: 'v', group_id: 'g', user_id: 'me', apartment_id: 'flat', scheduled_at: at.toISOString(), status: 'scheduled', notes: null, deleted: false } as unknown as Appointment;
const mount = (over: Partial<Parameters<typeof useViewingForm>[0]> = {}) =>
  renderHook(() => useViewingForm({ groupId: 'g', currentUserId: 'me', userSettings: { appointment_duration_minutes: 30 } as never, apartmentId: 'flat', ...over })).result;

beforeEach(() => {
  for (const t of ['viewings', 'homes', 'agents'] as const) stores[t] = observable({}) as never;
  put('homes', { id: 'flat', address: '1 High St', agent_id: null } as never);
  save.mockClear();
});

describe('useViewingForm', () => {
  it('books the slot it opened from, and writes only when the form has closed', () => {
    const form = mount({ at });
    expect([form.current.date, form.current.time]).toEqual(['2027-01-09', '14:30']);
    act(() => form.current.setTime('15:15'));
    const write = form.current.submit()!;
    expect(rows('viewings')).toEqual([]);
    act(write);
    expect(rows('viewings')).toMatchObject([{ apartment_id: 'flat', user_id: 'me', status: 'scheduled', notes: null, scheduled_at: new Date(2027, 0, 9, 15, 15).toISOString() }]);
    expect(save).not.toHaveBeenCalled();
  });

  it('starts at nine with no slot, and keeps the day when a field is cleared', () => {
    const form = mount();
    expect(form.current.time).toBe('09:00');
    const { date } = form.current;
    act(() => {
      form.current.setDate('');
      form.current.setTime('');
    });
    expect([form.current.date, form.current.time]).toEqual([date, '09:00']);
  });

  it('keeps the length picked for next time', () => {
    const form = mount({ at });
    act(() => form.current.setMinutes(45));
    act(form.current.submit()!);
    expect(save).toHaveBeenCalledWith({ appointment_duration_minutes: 45 });
  });

  it('adds the agent typed to the home', () => {
    const form = mount({ at });
    expect(form.current.asksAgent).toBe(true);
    act(() => form.current.setAgentName(' Kim '));
    act(form.current.submit()!);
    const [agent] = rows('agents');
    expect(agent).toMatchObject({ name: 'Kim', phone: null, user_id: 'me' });
    expect(rows('homes')).toMatchObject([{ agent_id: agent.id }]);
  });

  it('knows an agent by name, and takes a new phone number', () => {
    put('agents', { id: 'kim', name: 'Kim', phone: '1' } as never);
    const form = mount({ at });
    act(() => {
      form.current.setAgentName('kim');
      form.current.setAgentPhone('2');
    });
    act(form.current.submit()!);
    expect(rows('agents')).toMatchObject([{ id: 'kim', phone: '2' }]);
    expect(rows('homes')).toMatchObject([{ agent_id: 'kim' }]);
  });

  it('a form that picks the home saves nothing before that, and drops the agent typed for another', () => {
    put('homes', { id: 'house', address: '2 High St', agent_id: null } as never);
    const form = mount({ apartmentId: null, at });
    expect(form.current).toMatchObject({ canSave: false, asksAgent: false });
    expect(form.current.submit()).toBeNull();
    act(() => form.current.pickHome('flat'));
    act(() => form.current.setAgentName('Kim'));
    act(() => form.current.pickHome('house'));
    expect(form.current).toMatchObject({ canSave: true, agentName: '', home: { id: 'house' } });
  });

  it('an edit saves only what changed, over what somebody else did meanwhile', () => {
    put('viewings', viewing);
    const form = mount({ appointment: viewing });
    act(() => form.current.setNotes('Bring tape'));
    act(() => put('viewings', { ...viewing, status: 'viewed' }));
    act(form.current.submit()!);
    expect(rows('viewings')).toMatchObject([{ id: 'v', notes: 'Bring tape', status: 'viewed' }]);
    act(form.current.remove!);
    expect(rows('viewings')).toEqual([]);
  });
});

describe('useHomeViewing', () => {
  it('reads the home\'s own viewing and marks it viewed and back', () => {
    put('viewings', viewing);
    put('viewings', { ...viewing, id: 'other', apartment_id: 'house' });
    const { result } = renderHook(() => useHomeViewing({ groupId: 'g', currentUserId: 'me', apartmentId: 'flat', exitMs: 0 }));
    expect(result.current).toMatchObject({ viewed: false, viewing: { id: 'v' } });
    expect(result.current.when).toMatch(/ · 2:30/);
    act(() => void result.current.toggleViewed());
    expect(result.current.viewed).toBe(true);
    act(() => void result.current.toggleViewed());
    expect(result.current.viewed).toBe(false);
  });
});
