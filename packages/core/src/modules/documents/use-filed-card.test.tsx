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
const { clearFiledUndoneForTests, closeFiled, openFiledAgain, plainFiled, showFiled, markFiledRead, filedWasUndone } = await import('./filed-card');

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
    const calls = syncReminder.mock.calls as unknown as [unknown, { templateKey: string; date: string; due: string }][];
    expect(calls.map((c) => c[1].templateKey)).toEqual(['doc-reminder:d1:read-0', 'doc-reminder:d1:read-1']);
    expect(calls.map((c) => c[1].due)).toEqual(['2027-09-27', '2027-10-20']);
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
    expect(deleteReminders).toHaveBeenCalledWith(expect.anything(), 'g1', ['doc-reminder:d1:expiry', 'doc-reminder:d1:read-0']);
    expect(store$.d1.peek()).toMatchObject({ title: 'AAMI Home New Policy Details', doc_type: 'other', folder_id: null, expiry_date: null, tags: [] });
    expect(result.current.open).toBe(false);
    expect(filedWasUndone('d1')).toBe(true);
  });

  it('Undo also removes the reminder the edit form made, which the card knows nothing of', async () => {
    open();
    store$.d1.expiry_date.set('2027-06-20');
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
    await act(async () => result.current.undo());
    expect(deleteReminders).toHaveBeenCalledWith(expect.anything(), 'g1', ['doc-reminder:d1:expiry']);
    expect(store$.d1.peek().expiry_date).toBeNull();
  });

  it('says so when a reminder could not be removed, and still puts the file back', async () => {
    open();
    deleteReminders.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useFiledCard({ supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], api, onFailed }));
    await act(async () => result.current.undo());
    expect(onFailed).toHaveBeenCalledWith('Could not remove the reminder. Delete it in Tasks.');
    expect(store$.d1.peek().expiry_date).toBeNull();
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

describe('telling Rooftap from the card', () => {
  const change = { tool: 'create_cost_item', module: 'costs', verb: 'added', id: 'c1', summary: 'Add Home insurance to Costs', undo: { tool: 'delete_cost_item', args: { cost_item_id: 'c1' } } };
  const assistant = () => ({
    send: vi.fn(async () => ({
      conversation: { id: 'conv1' },
      messages: [{ id: 'm1', role: 'assistant', content: 'Added the cost line.', changes: [change], proposal: null }],
    })),
    undoChange: vi.fn(async () => ({ change: { ...change, undone: true } })),
  });

  it('sends the files and the words as one quick ask, and shows each change with Undo', async () => {
    open();
    const a = assistant();
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [{ id: 'f-ins', name: 'Insurance' }], assistant: a as never }));
    expect(result.current.canTell).toBe(true);
    await act(async () => {
      await result.current.tell('add the 1,284 to Costs');
    });
    const sent = (a.send.mock.calls as unknown as [{ text: string; kind: string }][])[0][0];
    expect(sent.kind).toBe('quick');
    expect(sent.text).toContain('document id d1');
    expect(sent.text).toContain('in the Insurance folder');
    expect(sent.text).toContain('add the 1,284 to Costs');
    expect(result.current.told[0]).toMatchObject({ state: 'done', reply: 'Added the cost line.', messageId: 'm1', changes: [change] });
    await act(async () => result.current.undoTold(result.current.told[0].id, 0));
    expect(a.undoChange).toHaveBeenCalledWith('m1', 0);
    expect(result.current.told[0].changes[0].undone).toBe(true);
  });

  it('a failed ask shows why and changes nothing', async () => {
    open();
    const a = assistant();
    a.send.mockRejectedValueOnce(new Error('The assistant comes with Plus.'));
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    await act(async () => {
      await result.current.tell('link it');
    });
    expect(result.current.told[0]).toMatchObject({ state: 'failed', reply: 'The assistant comes with Plus.' });
  });

  it('a link suggestion is done by telling Rooftap, then marked taken', async () => {
    store$.set({ d1: { ...structuredClone(doc), metadata: { read: { by: 'model', suggestions: [{ kind: 'link', label: 'Link to AAMI Home', date: null, amount: null, target: 'AAMI Home' }] } } } as Document });
    open();
    const a = assistant();
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    expect(result.current.suggestionCount).toBe(1);
    await act(async () => result.current.take(result.current.entries[0], result.current.entries[0].suggestions[0]));
    expect((a.send.mock.calls as unknown as [{ text: string }][])[0][0].text).toContain('Link it to "AAMI Home".');
    expect(result.current.suggestionCount).toBe(0);
  });

  it('without the Assistant there is no Tell line and no link suggestion', () => {
    store$.set({ d1: { ...structuredClone(doc), metadata: { read: { by: 'rules', suggestions: [{ kind: 'link', label: 'Link', date: null, amount: null, target: 'X' }] } } } as Document });
    open();
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [] }));
    expect(result.current.canTell).toBe(false);
    expect(result.current.suggestionCount).toBe(0);
  });

  it('the card Undo also takes back what Rooftap did', async () => {
    open();
    const a = assistant();
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    await act(async () => {
      await result.current.tell('add it to Costs');
    });
    await act(async () => result.current.undo());
    expect(a.undoChange).toHaveBeenCalledWith('m1', 0);
    expect(result.current.open).toBe(false);
  });

  it('a link Rooftap could not make stays open', async () => {
    store$.set({ d1: { ...structuredClone(doc), metadata: { read: { by: 'model', suggestions: [{ kind: 'link', label: 'Link', date: null, amount: null, target: 'X' }] } } } as Document });
    open();
    const a = assistant();
    a.send.mockResolvedValueOnce({ conversation: { id: 'c' }, messages: [{ id: 'm1', role: 'assistant', content: 'I found no X.', changes: [], proposal: null }] });
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    await act(async () => result.current.take(result.current.entries[0], result.current.entries[0].suggestions[0]));
    expect(result.current.suggestionCount).toBe(1);
    expect(result.current.told[0].reply).toBe('I found no X.');
  });

  it('a cost told to Rooftap is not offered again, on the card or later', async () => {
    store$.set({ d1: { ...structuredClone(doc), doc_type: 'invoice', metadata: { read: { by: 'model', suggestions: [{ kind: 'cost', label: 'Add 1,284 to Costs', date: null, amount: 1284, target: null }] } } } as Document });
    open();
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: assistant() as never }));
    expect(result.current.suggestionCount).toBe(1);
    await act(async () => {
      await result.current.tell('add it to Costs');
    });
    expect(result.current.suggestionCount).toBe(0);
    expect(result.current.entries[0].actions).not.toContain('cost');
    expect(result.current.entries[0].actions).not.toContain('grocery');
    // Closed and opened again later: still not offered.
    act(() => result.current.looksRight());
    act(() => openFiledAgain({ storeId: 'd1', groupId: 'g1', filename: 'a.pdf', title: 'Policy', docType: 'invoice', folderId: null }));
    expect(result.current.suggestionCount).toBe(0);
    expect(result.current.entries[0].actions).not.toContain('cost');
    expect(result.current.entries[0].done).toEqual([]);
  });

  it('Undo while Rooftap is still working takes back what it then did', async () => {
    open();
    const a = assistant();
    const answer = await a.send();
    let finish: (v: typeof answer) => void = () => {};
    a.send.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    let asked: Promise<unknown> = Promise.resolve();
    act(() => void (asked = result.current.tell('add it to Costs')));
    await act(async () => result.current.undo());
    await act(async () => {
      finish(answer);
      await asked;
    });
    expect(a.undoChange).toHaveBeenCalledWith('m1', 0);
    expect(result.current.told).toEqual([]);
  });

  it('a card opened again for its suggestions has no Undo, and leaves the file as it is', async () => {
    closeFiled();
    openFiledAgain({ storeId: 'd1', groupId: 'g1', filename: 'a.pdf', title: 'Policy', docType: 'insurance', folderId: null });
    const before = structuredClone(store$.d1.peek());
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [] }));
    expect(result.current.canUndo).toBe(false);
    expect(result.current.title).toBe('Suggestions');
    await act(async () => result.current.undo());
    expect(store$.d1.peek()).toEqual(before);
  });

  it('a cost Rooftap took back can be added again', async () => {
    store$.set({ d1: { ...structuredClone(doc), doc_type: 'invoice', metadata: {} } as Document });
    open();
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: assistant() as never }));
    await act(async () => void (await result.current.tell('add it to Costs')));
    expect(result.current.entries[0].actions).not.toContain('cost');
    await act(async () => result.current.undoTold(result.current.told[0].id, 0));
    expect(result.current.entries[0].actions).toContain('cost');
  });

  it('a bill can not be tapped into Costs while Rooftap may be adding it, nor told about while it is being added', async () => {
    store$.set({ d1: { ...structuredClone(doc), doc_type: 'invoice', metadata: {} } as Document });
    open();
    const a = assistant();
    const answer = await a.send();
    a.send.mockClear();
    let finish: (v: typeof answer) => void = () => {};
    a.send.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    let asked: Promise<unknown> = Promise.resolve();
    act(() => void (asked = result.current.tell('add it to Costs')));
    expect(result.current.entries[0].asking).toBe(true);
    // Closing the card and opening it again does not free the button.
    act(() => result.current.looksRight());
    act(() => openFiledAgain({ storeId: 'd1', groupId: 'g1', filename: 'a.pdf', title: 'Policy', docType: 'invoice', folderId: null }));
    expect(result.current.entries[0].asking).toBe(true);
    await act(async () => void (await result.current.act('d1', 'cost')));
    expect(runFileAction).not.toHaveBeenCalled();
    await act(async () => {
      finish(answer);
      await asked;
    });

    store$.set({ d1: { ...structuredClone(doc), doc_type: 'invoice', metadata: {} } as Document });
    act(() => closeFiled());
    act(() => open());
    let added: (v: unknown) => void = () => {};
    runFileAction.mockReturnValueOnce(new Promise((r) => (added = r)));
    let adding: Promise<unknown> = Promise.resolve();
    act(() => void (adding = result.current.act('d1', 'cost')));
    await act(async () => void (await result.current.tell('add it to Costs')));
    expect(a.send).toHaveBeenCalledTimes(1);
    await act(async () => {
      added(null);
      await adding;
    });
  });

  it('says so when what Rooftap did could not be taken back', async () => {
    open();
    const a = assistant();
    a.undoChange.mockRejectedValue(new Error('offline'));
    const failed = vi.fn();
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: failed, supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    await act(async () => void (await result.current.tell('add it to Costs')));
    await act(async () => result.current.undo());
    expect(failed).toHaveBeenCalledWith(expect.stringMatching(/^Could not take back/));
    // The cost is still in Costs, so the file remembers it.
    expect((store$.d1.metadata.peek() as { filed?: unknown[] }).filed).toHaveLength(1);
  });

  it('Undo takes back an ask that Rooftap answers while an earlier one is being taken back', async () => {
    open();
    const a = assistant();
    const answer = await a.send();
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    await act(async () => void (await result.current.tell('add it to Costs')));
    let finish: (v: typeof answer) => void = () => {};
    a.send.mockReturnValueOnce(new Promise((r) => (finish = r)));
    let tookBack: () => void = () => {};
    a.undoChange.mockImplementationOnce((() => new Promise<void>((r) => (tookBack = r))) as never);
    let asked: Promise<unknown> = Promise.resolve();
    act(() => void (asked = result.current.tell('and link it')));
    let undone: Promise<unknown> = Promise.resolve();
    act(() => void (undone = result.current.undo()));
    await act(async () => {
      finish({ ...answer, messages: [{ ...answer.messages[0], id: 'm2' }] });
      await asked;
    });
    expect(a.undoChange).toHaveBeenCalledWith('m2', 0);
    await act(async () => {
      tookBack();
      await undone;
    });
    expect(store$.d1.metadata.peek()?.filed ?? []).toEqual([]);
  });

  describe('when the household has Rooftap ask first', () => {
    const held = (tool = 'create_cost_item', args: Record<string, unknown> = { document_id: 'd1' }) => ({ conversation: { id: 'c' }, messages: [{ id: 'm1', role: 'assistant', content: 'Add it to Costs?', proposal: { state: 'pending', items: [{ tool, module: 'costs', args, summary: 'Add it' }] } }] });
    const yes = (tool = 'create_cost_item') => ({ message: { id: 'm1', proposal: { state: 'confirmed', items: [{ tool, changes: [{ ...change, tool }] }] } }, outcome: { content: 'Done: Add it.', outcome: true } });
    const card = (a: unknown) => renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));

    it('Do it on the card makes the change, with its Undo, and the bill is not offered again meanwhile', async () => {
      store$.set({ d1: { ...structuredClone(doc), doc_type: 'invoice', metadata: {} } as Document });
      open();
      const a = { ...assistant(), decide: vi.fn(async () => yes()) };
      a.send.mockResolvedValueOnce(held() as never);
      const { result } = card(a);
      await act(async () => void (await result.current.tell('add it to Costs')));
      expect(result.current.told[0]).toMatchObject({ held: true, reply: 'Add it to Costs?' });
      expect(result.current.entries[0].actions).not.toContain('cost');
      await act(async () => void (await result.current.decide(result.current.told[0].id, true)));
      expect(a.decide).toHaveBeenCalledWith('m1', 'confirm');
      expect(result.current.told[0]).toMatchObject({ held: false, partial: false, changes: [change] });
      expect((store$.d1.metadata.peek() as { filed?: unknown[] }).filed).toHaveLength(1);
      await act(async () => result.current.undoTold(result.current.told[0].id, 0));
      expect(a.undoChange).toHaveBeenCalledWith('m1', 0);
    });

    it('Not now changes nothing, and the cost can be added by hand', async () => {
      store$.set({ d1: { ...structuredClone(doc), doc_type: 'invoice', metadata: {} } as Document });
      open();
      const a = { ...assistant(), decide: vi.fn(async () => ({ message: { id: 'm1', proposal: { state: 'declined', items: [] } }, outcome: { content: 'Nothing was changed.' } })) };
      a.send.mockResolvedValueOnce(held() as never);
      const { result } = card(a);
      await act(async () => void (await result.current.tell('add it to Costs')));
      await act(async () => void (await result.current.decide(result.current.told[0].id, false)));
      expect(a.decide).toHaveBeenCalledWith('m1', 'decline');
      expect(result.current.told[0]).toMatchObject({ held: false, changes: [], reply: 'Nothing was changed.' });
      expect(result.current.entries[0].actions).toContain('cost');
    });

    it('a tap on Link is the yes to a link, never to anything else', async () => {
      const read = { read: { by: 'model', suggestions: [{ kind: 'link', label: 'Link', date: null, amount: null, target: 'X' }] } };
      store$.set({ d1: { ...structuredClone(doc), metadata: read } as Document });
      open();
      const a = { ...assistant(), decide: vi.fn(async () => yes('link_document')) };
      a.send.mockResolvedValueOnce(held('link_document') as never);
      const { result } = card(a);
      await act(async () => result.current.take(result.current.entries[0], result.current.entries[0].suggestions[0]));
      expect(a.decide).toHaveBeenCalledWith('m1', 'confirm');
      expect(result.current.suggestionCount).toBe(0);

      // Another change, or a link of another file, still waits for its own yes.
      for (const other of [held('create_cost_item'), held('link_document', { document_id: 'd9' })]) {
        a.decide.mockClear();
        store$.set({ d1: { ...structuredClone(doc), metadata: read } as Document });
        act(() => closeFiled());
        act(() => open());
        a.send.mockResolvedValueOnce(other as never);
        await act(async () => result.current.take(result.current.entries[0], result.current.entries[0].suggestions[0]));
        expect(a.decide).not.toHaveBeenCalled();
        expect(result.current.suggestionCount).toBe(1);
      }
    });

    it('a yes whose answer was lost is read back from the chat, so the bill is never offered twice', async () => {
      store$.set({ d1: { ...structuredClone(doc), doc_type: 'invoice', metadata: {} } as Document });
      open();
      const a = { ...assistant(), decide: vi.fn(async () => Promise.reject(new Error('timeout'))), messages: vi.fn(async () => ({ messages: [yes().message] })) };
      a.send.mockResolvedValueOnce(held() as never);
      const { result } = card(a);
      await act(async () => void (await result.current.tell('add it to Costs')));
      await act(async () => void (await result.current.decide(result.current.told[0].id, true)));
      expect(result.current.told[0]).toMatchObject({ held: false, changes: [change] });
      expect(result.current.entries[0].actions).not.toContain('cost');
    });

    it('closing the card turns down what is still held, also when the answer comes after', async () => {
      open();
      const a = { ...assistant(), decide: vi.fn(async () => yes()) };
      a.send.mockResolvedValueOnce(held() as never);
      const { result } = card(a);
      await act(async () => void (await result.current.tell('add it to Costs')));
      await act(async () => result.current.looksRight());
      expect(a.decide).toHaveBeenCalledWith('m1', 'decline');

      a.decide.mockClear();
      act(() => open());
      let finish: (v: unknown) => void = () => {};
      a.send.mockReturnValueOnce(new Promise((r) => (finish = r)) as never);
      let asked: Promise<unknown> = Promise.resolve();
      act(() => void (asked = result.current.tell('add it to Costs')));
      await act(async () => result.current.undo());
      await act(async () => {
        finish(held());
        await asked;
      });
      expect(a.decide).toHaveBeenCalledWith('m1', 'decline');
    });

    it('the card Undo turns down what is still held', async () => {
      open();
      const a = { ...assistant(), decide: vi.fn(async () => yes()) };
      a.send.mockResolvedValueOnce(held() as never);
      const { result } = card(a);
      await act(async () => void (await result.current.tell('add it to Costs')));
      await act(async () => result.current.undo());
      expect(a.decide).toHaveBeenCalledWith('m1', 'decline');
    });
  });

  it('remembers every cost Rooftap added from one ask', async () => {
    open();
    const a = assistant();
    const answer = await a.send();
    a.send.mockResolvedValueOnce({ ...answer, messages: [{ ...answer.messages[0], changes: [change, { ...change, id: 'c-two' }] }] } as never);
    const { result } = renderHook(() => useFiledCard({ api: {} as never, onFailed: vi.fn(), supabase: supabase().client, groupId: 'g1', userId: 'u1', folders: [], assistant: a as never }));
    await act(async () => void (await result.current.tell('add both to Costs')));
    expect((store$.d1.metadata.peek() as { filed?: { id: string }[] }).filed?.map((f) => f.id)).toContain('c-two');
    expect((store$.d1.metadata.peek() as { filed?: unknown[] }).filed).toHaveLength(2);
  });
});
