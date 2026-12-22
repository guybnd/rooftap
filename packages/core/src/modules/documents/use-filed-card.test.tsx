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

const runFileAction = vi.fn();
const undoFileAction = vi.fn(async () => undefined);
vi.mock('./file-actions', async (orig) => ({ ...(await orig<object>()), runFileAction, undoFileAction }));
const api = {} as never;
const onFailed = vi.fn();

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
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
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
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
    await act(async () => result.current.take(result.current.entries[0], result.current.entries[0].suggestions[0]));
    expect(result.current.suggestionCount).toBe(2);
  });

  it('Undo puts the file back, removes reminders taken from it and closes the card', async () => {
    open();
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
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
    const { result } = renderHook(() => useFiledCard({ supabase: s.client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
    await act(async () => result.current.undo());
    expect(s.update).toHaveBeenCalledWith(expect.objectContaining({ title: 'AAMI Home New Policy Details', folder_id: null }));
  });

  it('Undo while a reminder is being made takes that reminder back too', async () => {
    open();
    let finish: (v: string) => void = () => {};
    syncReminder.mockImplementationOnce(() => new Promise<string>((r) => (finish = r)) as never);
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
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
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
    const entry = result.current.entries[0];
    await act(async () => {
      await Promise.all([result.current.take(entry, entry.suggestions[0]), result.current.take(entry, entry.suggestions[0])]);
    });
    expect(syncReminder).toHaveBeenCalledTimes(1);
  });

  it("never shows another household's card", () => {
    open('g2');
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
    expect(result.current.open).toBe(false);
  });

  const card = (over: object = {}) => renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed, ...over }));

  it('one tap makes the file a cost, once, and the offer goes away', async () => {
    let finish: (v: unknown) => void = () => {};
    runFileAction.mockReturnValue(new Promise((r) => (finish = r)));
    open();
    const { result } = card();
    expect(result.current.entries[0].actions).toContain('cost');
    await act(async () => {
      void result.current.act('d1', 'cost');
      void result.current.act('d1', 'cost');
    });
    expect(result.current.entries[0].busy).toBe('cost');
    await act(async () => finish({ kind: 'cost', id: 'c1', amount: 1200 }));
    expect(runFileAction).toHaveBeenCalledTimes(1);
    expect(result.current.entries[0]).toMatchObject({ busy: null, done: [{ kind: 'cost', id: 'c1', amount: 1200 }] });
    expect(result.current.entries[0].actions).not.toContain('cost');
  });

  it('says so when it could not, and keeps the offer', async () => {
    runFileAction.mockResolvedValue(null);
    open();
    const { result } = card();
    await act(async () => void (await result.current.act('d1', 'cost')));
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(result.current.entries[0].actions).toContain('cost');
  });

  it('Undo takes back what the file was turned into, also when it finishes after', async () => {
    const done = { kind: 'cost', id: 'c1', amount: 1200 };
    runFileAction.mockResolvedValue(done);
    open();
    const { result } = card();
    await act(async () => void (await result.current.act('d1', 'cost')));
    await act(async () => result.current.undo());
    expect(undoFileAction).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 'd1' }), done);
    expect(store$.d1.peek().metadata).toEqual({});

    clearFiledUndoneForTests();
    undoFileAction.mockClear();
    let finish: (v: unknown) => void = () => {};
    runFileAction.mockReturnValue(new Promise((r) => (finish = r)));
    await act(async () => open());
    await act(async () => void result.current.act('d1', 'cost'));
    await act(async () => result.current.undo());
    await act(async () => finish(done));
    expect(undoFileAction).toHaveBeenCalledTimes(1);
    expect(store$.d1.peek().metadata).toEqual({});
  });

  it('Accept all adds one cost for a bill the read suggests two for', async () => {
    const cost = (label: string) => ({ kind: 'cost', label, date: null, amount: 10, target: null });
    store$.set({ d1: { ...structuredClone(doc), metadata: { read: { by: 'model', suggestions: [cost('Add the premium'), cost('Add the first payment')] } } } as never });
    runFileAction.mockResolvedValue({ kind: 'cost', id: 'c1', amount: 1000 });
    open();
    const { result } = card();
    await act(async () => result.current.acceptAll());
    expect(runFileAction).toHaveBeenCalledTimes(1);
    expect(result.current.suggestionCount).toBe(0);
  });

  it('Undo puts the file back and says so when its cost could not be removed', async () => {
    runFileAction.mockResolvedValue({ kind: 'cost', id: 'c1', amount: 1000 });
    open();
    const { result } = card();
    await act(async () => void (await result.current.act('d1', 'cost')));
    undoFileAction.mockRejectedValueOnce(new Error('offline'));
    await act(async () => result.current.undo());
    expect(store$.d1.peek()).toMatchObject({ doc_type: 'other', folder_id: null });
    expect(onFailed).toHaveBeenCalledWith('Could not remove the cost. Delete it in Costs.');
  });

  it('a cost the read suggests is added with its amount, and is not offered twice', async () => {
    store$.set({ d1: { ...structuredClone(doc), metadata: { read: { by: 'model', suggestions: [{ kind: 'cost', label: 'Add the premium', date: '2026-10-27', amount: 1204, target: null }] } } } as never });
    runFileAction.mockResolvedValue({ kind: 'cost', id: 'c1', amount: 120400 });
    open();
    const { result } = card();
    expect(result.current.entries[0].actions).not.toContain('cost');
    await act(async () => result.current.take(result.current.entries[0], result.current.entries[0].suggestions[0]));
    expect(runFileAction).toHaveBeenCalledWith('cost', expect.anything(), { amount: 1204, date: '2026-10-27' });
    expect(result.current.suggestionCount).toBe(0);
    expect(result.current.entries[0].done).toHaveLength(1);
  });

  it('a bill still being read when the person leaves and comes back is not offered again', async () => {
    store$.d1.set({ ...structuredClone(doc), doc_type: 'invoice', metadata: {} } as Document);
    open();
    let finish: (v: unknown) => void = () => {};
    runFileAction.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const args = { supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed };
    const first = renderHook(() => useFiledCard(args));
    let adding: Promise<unknown> = Promise.resolve();
    act(() => void (adding = first.result.current.act('d1', 'cost')));
    first.unmount();
    const again = renderHook(() => useFiledCard(args));
    expect(again.result.current.entries[0].busy).toBe('cost');
    await act(async () => void (await again.result.current.act('d1', 'cost')));
    expect(runFileAction).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ kind: 'cost', id: 'c1', amount: 100 });
      await adding;
    });
    expect(again.result.current.entries[0]).toMatchObject({ busy: null, done: [{ id: 'c1' }] });
  });
});
