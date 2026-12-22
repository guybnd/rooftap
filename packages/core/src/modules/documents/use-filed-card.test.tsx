// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { observable } from '@legendapp/state';
import type { Document } from '../../types';

const store$ = observable<Record<string, Document>>({});
vi.mock('../../data/stores', () => ({ documents$: () => store$ }));
vi.mock('../../data/use-rows', async () => {
  const { use$ } = await import('@legendapp/state/react');
  return { useRows: (s: typeof store$, where: (r: Document) => boolean) => Object.values(use$(s) ?? {}).filter(where) };
});
vi.mock('../../data/create-group-store', () => ({
  useStoreHelpers: (s: typeof store$) => ({ patchRow: (id: string, patch: Partial<Document>) => (s as never as Record<string, { assign: (p: unknown) => void }>)[id].assign(patch) }),
}));
const syncReminder = vi.fn(async () => 'task-1');
const deleteReminders = vi.fn(async () => undefined);
vi.mock('../../reminders', async (orig) => ({ ...(await orig<object>()), syncReminder, deleteReminders }));

const { useFiledCard } = await import('./use-filed-card');
const { clearFiledUndoneForTests, closeFiled, plainFiled, showFiled, markFiledRead, filedWasUndone } = await import('./filed-card');

const reminder = (date: string) => ({ kind: 'reminder', label: 'Remind you before it renews', date, amount: null, target: null });
const doc = {
  id: 'd1',
  group_id: 'g1',
  filename: 'AAMI Home New Policy Details.pdf',
  mime_type: 'application/pdf',
  title: 'AAMI home insurance policy',
  doc_type: 'insurance',
  folder_id: 'f-ins',
  expiry_date: '2027-10-27',
  tags: ['insurance'],
  deleted: false,
  metadata: { read: { by: 'model', suggestions: [reminder('2027-09-27'), reminder('2027-10-20')] } },
} as unknown as Document;

const supabase = () => {
  const update = vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })) }));
  const select = vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: async () => ({ data: { metadata: {}, deleted: false } }) })) }));
  return { client: { from: vi.fn(() => ({ update, select })) } as never, update };
};

function open(groupId = 'g1') {
  showFiled(groupId, [plainFiled(doc, null)]);
  markFiledRead('d1');
}

beforeEach(() => {
  closeFiled();
  clearFiledUndoneForTests();
  store$.set({ d1: structuredClone(doc) });
  vi.clearAllMocks();
});

describe('useFiledCard', () => {
  it('Accept all takes every suggestion, each with its own reminder on its own day', async () => {
    open();
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [] }));
    expect(result.current.suggestionCount).toBe(2);
    await act(async () => result.current.acceptAll());
    expect(syncReminder).toHaveBeenCalledTimes(2);
    const calls = syncReminder.mock.calls as unknown as [unknown, { templateKey: string; date: string; dueOnDate: boolean }][];
    expect(calls.map((c) => c[1].templateKey)).toEqual(['doc-reminder:d1:read-0', 'doc-reminder:d1:read-1']);
    expect(calls.every((c) => c[1].dueOnDate)).toBe(true);
    expect(result.current.suggestionCount).toBe(0);
    expect((store$.d1.peek().metadata as { read: { answered: number[] } }).read.answered).toEqual([0, 1]);
  });

  it('a reminder that could not be made stays open', async () => {
    open();
    syncReminder.mockResolvedValueOnce(null as never);
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [] }));
    await act(async () => result.current.take(result.current.entries[0], result.current.entries[0].suggestions[0]));
    expect(result.current.suggestionCount).toBe(2);
  });

  it('Undo puts the file back, removes reminders taken from it and closes the card', async () => {
    open();
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [] }));
    await act(async () => result.current.take(result.current.entries[0], result.current.entries[0].suggestions[0]));
    await act(async () => result.current.undo());
    expect(deleteReminders).toHaveBeenCalledWith(expect.anything(), 'g1', ['doc-reminder:d1:read-0']);
    expect(store$.d1.peek()).toMatchObject({ title: 'AAMI Home New Policy Details', doc_type: 'other', folder_id: null, expiry_date: null, tags: [] });
    expect(result.current.open).toBe(false);
    expect(filedWasUndone('d1')).toBe(true);
  });

  it('Undo also puts back a file the store has not pulled yet', async () => {
    store$.set({});
    open();
    const s = supabase();
    const { result } = renderHook(() => useFiledCard({ supabase: s.client, groupId: 'g1', userId: 'u1', folders: [] }));
    await act(async () => result.current.undo());
    expect(s.update).toHaveBeenCalledWith(expect.objectContaining({ title: 'AAMI Home New Policy Details', folder_id: null }));
  });

  it('Undo while a reminder is being made takes that reminder back too', async () => {
    open();
    let finish: (v: string) => void = () => {};
    syncReminder.mockImplementationOnce(() => new Promise<string>((r) => (finish = r)) as never);
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [] }));
    const entry = result.current.entries[0];
    let taking: Promise<void> = Promise.resolve();
    act(() => {
      taking = result.current.take(entry, entry.suggestions[0]);
    });
    await act(async () => result.current.undo());
    await act(async () => {
      finish('task-1');
      await taking;
    });
    expect(deleteReminders).toHaveBeenLastCalledWith(expect.anything(), 'g1', ['doc-reminder:d1:read-0']);
    expect((store$.d1.peek().metadata as { read?: unknown }).read).toBeUndefined();
  });

  it('a second tap on the same Add makes no second reminder', async () => {
    open();
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [] }));
    const entry = result.current.entries[0];
    await act(async () => {
      await Promise.all([result.current.take(entry, entry.suggestions[0]), result.current.take(entry, entry.suggestions[0])]);
    });
    expect(syncReminder).toHaveBeenCalledTimes(1);
  });

  it("never shows another household's card", () => {
    open('g2');
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [] }));
    expect(result.current.open).toBe(false);
  });
});
