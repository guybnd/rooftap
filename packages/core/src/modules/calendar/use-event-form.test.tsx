// @vitest-environment jsdom
// The event sheet's logic, once for both apps.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Document, GroupEvent } from '../../types';
import { setAppToast } from '../../app-toast';
import { createEventReader } from './event-reader';
import { useEventForm } from './use-event-form';

const store = vi.hoisted(() => ({ link: vi.fn(async () => {}), save: vi.fn(), unlink: vi.fn(async () => {}), listed: [] as unknown[] }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ server: () => true, feature: () => true }) }));
vi.mock('./event-tickets', () => ({ EVENT_TICKETS_FOLDER_NAME: 'Event tickets', linkEventTicket: store.link, saveEventTicket: store.save }));
vi.mock('../documents/documents', () => ({ listDocuments: async () => store.listed, listDocumentsForEntity: async () => [], unlinkDocument: store.unlink }));

// The store's copy of an event, when it changed after the sheet opened.
const live = vi.hoisted(() => ({ now: null as object | null }));
vi.mock('../../data/edited-row', async (real) => ({ ...(await real<object>()), liveRow: (_: unknown, row: object) => live.now ?? row }));

const said: string[] = [];
const doc = (id: string) => ({ id, title: id, filename: `${id}.pdf` }) as Document;
const reader = { link: vi.fn(), file: vi.fn(), document: vi.fn() };
const client = {} as never;

function open(input: Partial<Parameters<typeof useEventForm>[0]> = {}) {
  const onSave = vi.fn();
  const onClose = vi.fn();
  const hook = renderHook(() =>
    useEventForm({
      open: true,
      groupId: 'g1',
      household: { home_lat: null, home_lng: null },
      userSettings: null,
      memberCount: 2,
      defaultDate: '2027-01-10',
      defaultTime: '18:00',
      showBudget: true,
      lookups: { forecast: async () => null, travel: async () => null },
      reader,
      getClient: () => client,
      onSave,
      onClose,
      ...input,
    }),
  );
  return { ...hook, onSave, onClose };
}

beforeEach(() => setAppToast({ message: vi.fn(), success: (t) => said.push(t), error: (t) => said.push(t) }));
afterEach(() => {
  setAppToast(null);
  said.length = 0;
  store.listed = [];
  live.now = null;
  vi.clearAllMocks();
});

describe('useEventForm', () => {
  it('the end follows the start, and picking the length again clears it', () => {
    const { result } = open();
    act(() => result.current.pickDuration(120));
    expect(result.current.form).toMatchObject({ end_date: '2027-01-10', end_time: '20:00' });
    act(() => result.current.setStart('2027-01-11', '19:00'));
    expect(result.current.form).toMatchObject({ end_date: '2027-01-11', end_time: '21:00' });
    expect(result.current.duration).toBe(120);
    act(() => result.current.pickDuration(120));
    expect(result.current.form.end_time).toBe('');
    act(() => result.current.toggleCustomEnd());
    expect([result.current.customEnd, result.current.duration, result.current.form.end_time]).toEqual([true, null, '20:00']);
    act(() => result.current.toggleCustomEnd());
    expect([result.current.customEnd, result.current.form.end_time]).toEqual([false, '']);
  });

  it('adds a reminder typed by hand, and says when it is wrong', () => {
    const { result } = open();
    act(() => result.current.set({ reminderOpen: true, reminderText: '0' }));
    expect(result.current.reminderWrong).toBe(true);
    act(() => result.current.set({ reminderText: '5' }));
    act(() => void result.current.addReminder());
    expect(result.current.otherReminders).toEqual([5]);
    expect(result.current.form.reminderOpen).toBe(false);
  });

  it('fills from a link, keeps a cost that is already there, and says what went wrong', async () => {
    const { result } = open();
    await act(() => result.current.fillFromLink());
    expect(said).toEqual(['Paste a link to the event page.']);
    reader.link.mockResolvedValueOnce({ ok: true, details: { title: 'Night market', price_total: 80 } });
    act(() => result.current.set({ link: 'https://example.com/e', cost: 20 }));
    await act(() => result.current.fillFromLink());
    expect(result.current.form).toMatchObject({ title: 'Night market', cost: 20 });
    reader.link.mockResolvedValueOnce({ ok: false, error: "Couldn't read that. Try again." });
    await act(() => result.current.fillFromLink());
    expect(said.at(-1)).toBe("Couldn't read that. Try again.");
    expect(result.current.filling).toBeNull();
  });

  it('a new event links its tickets when it saves: a scanned one, and one from Documents', async () => {
    store.save.mockResolvedValueOnce(doc('scan'));
    store.listed = [doc('old')];
    const { result, onSave, onClose } = open();
    const file = { body: new ArrayBuffer(1), filename: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1 };
    await act(() => result.current.fillFromTicket(async () => ({ result: { ok: true, details: { title: 'Concert' } }, file })));
    await waitFor(() => expect(result.current.tickets.candidates).toHaveLength(1));
    await act(() => result.current.tickets.pick('old'));
    expect(result.current.tickets.candidates).toEqual([]);
    act(() => result.current.submit());
    const saved = onSave.mock.calls[0][0] as GroupEvent;
    expect(saved).toMatchObject({ title: 'Concert', group_id: 'g1' });
    await waitFor(() => expect(store.link.mock.calls.map((c) => (c as unknown[]).slice(2))).toEqual([['scan', saved.id], ['old', saved.id]]));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('two people edit one event', () => {
    const party = { id: 'e1', group_id: 'g1', title: 'Party', starts_at: '2027-01-10T08:00:00.000Z', is_all_day: false, location: 'Y', travel_mode: 'drive', travel_minutes: 10 } as unknown as GroupEvent;
    const lookups = { forecast: async () => null, travel: async (place: string) => (place === 'Y' ? 10 : 30) } as never;
    const edit = async (change: object, now: object) => {
      vi.useFakeTimers();
      const { result, onSave } = open({ event: party, lookups, household: { home_lat: 1, home_lng: 1 } });
      act(() => result.current.set(change));
      await act(() => vi.advanceTimersByTimeAsync(5000));
      vi.useRealTimers();
      live.now = { ...party, ...now };
      act(() => result.current.submit());
      return onSave.mock.calls[0][0];
    };

    it('a new place someone else picked keeps its own travel time', async () => {
      const saved = await edit({ title: 'Party 2' }, { location: 'X', travel_minutes: 55 });
      expect(saved).toMatchObject({ title: 'Party 2', location: 'X', travel_mode: 'drive', travel_minutes: 55 });
    });

    it('turning travel off, or picking All day, keeps the new place', async () => {
      const x = { location: 'X', travel_minutes: 55 };
      expect(await edit({ travel_mode: null }, x)).toMatchObject({ location: 'X', travel_mode: null, travel_minutes: null });
      expect(await edit({ is_all_day: true }, x)).toMatchObject({ location: 'X', is_all_day: true, travel_mode: null, travel_minutes: null });
    });

    it('another way to a place someone else picked waits for its own travel time', async () => {
      expect(await edit({ travel_mode: 'walk' }, { location: 'X', travel_minutes: 55 })).toMatchObject({ location: 'X', travel_mode: 'walk', travel_minutes: null });
    });

    it('a place picked here is saved with its travel time', async () => {
      const saved = await edit({ location: 'Z' }, { title: 'Big party', location: 'X', travel_minutes: 55 });
      expect(saved).toMatchObject({ title: 'Big party', location: 'Z', travel_mode: 'drive', travel_minutes: 30 });
    });
  });

  it('an event made from a document starts with what was read from it', () => {
    const { result } = open({ details: { title: 'Dentist', price_total: 60 }, tickets: [doc('letter')] });
    expect(result.current.form).toMatchObject({ title: 'Dentist', cost: 60 });
    expect(result.current.tickets.shown.map((d) => d.id)).toEqual(['letter']);
  });
});

describe('createEventReader', () => {
  const api = (answer: () => Promise<Response>) => createEventReader({ fetch: vi.fn(answer), json: vi.fn() });

  it('gives the server\'s own words, or a plain one when nothing answers', async () => {
    expect(await api(async () => new Response('{"error":"Too many today."}', { status: 429 })).link('x')).toEqual({ ok: false, error: 'Too many today.' });
    expect(await api(async () => Promise.reject(new Error('socket'))).link('x')).toEqual({ ok: false, error: "Couldn't reach the server. Try again." });
    expect(await api(async () => Promise.reject(new Error('No server configured.'))).link('x')).toEqual({ ok: false, error: 'No server configured.' });
  });
});
