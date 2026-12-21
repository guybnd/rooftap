import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistantConversation, AssistantMessage } from './assistant-api';

const conversation = (id: string, over: Partial<AssistantConversation> = {}): AssistantConversation =>
  ({ id, kind: 'chat', title: id, pinned: false, last_active_at: '2026-10-21T07:00:00Z', closes_at: null, pending: 0, unread: false, ...over }) as AssistantConversation;
const message = (id: string): AssistantMessage =>
  ({ id, role: 'assistant', content: id, author: null, channel: 'app', created_at: '2026-10-21T07:00:00Z', proposal: null, cost_micros: null }) as AssistantMessage;

// Each test loads a fresh module (the cache is module state) against a fresh device store.
async function load(store: Map<string, string>) {
  vi.resetModules();
  const env = await import('../../data/store-environment');
  env.configureStoreEnvironment({
    keyValue: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
  } as Parameters<typeof env.configureStoreEnvironment>[0]);
  return import('./assistant-thread');
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('thread cache on the device', () => {
  it('keeps read threads across a restart, without the household alias or unsent messages', async () => {
    const store = new Map<string, string>();
    const first = await load(store);
    first.rememberThread(conversation('h1', { kind: 'household' }), [message('m1')]);
    first.rememberThread(conversation('c1'), [message('m2'), message('local-1')]);
    vi.advanceTimersByTime(500);

    const second = await load(store);
    expect(second.cachedThread('c1')?.messages.map((m) => m.id)).toEqual(['m2']);
    expect(second.cachedThread('h1')?.conversation.kind).toBe('household');
    expect(second.cachedThread('household')).toBeNull();
    expect(second.cachedConversations().map((c) => c.id).sort()).toEqual(['c1', 'h1']);
  });

  it('forgets everything on sign-out', async () => {
    const store = new Map<string, string>();
    const first = await load(store);
    first.rememberThread(conversation('c1'), [message('m1')]);
    vi.advanceTimersByTime(500);
    first.clearThreadCache();

    const second = await load(store);
    expect(second.cachedThread('c1')).toBeNull();
  });
});

describe('unchanged threads skip the device write', () => {
  function countingStore() {
    const store = new Map<string, string>();
    const writes = { n: 0 };
    return { store, writes };
  }
  async function loadCounting(store: Map<string, string>, writes: { n: number }) {
    vi.resetModules();
    const env = await import('../../data/store-environment');
    env.configureStoreEnvironment({
      keyValue: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => {
          writes.n++;
          store.set(k, v);
        },
      },
    } as Parameters<typeof env.configureStoreEnvironment>[0]);
    return import('./assistant-thread');
  }

  it('remembering the same household thread again writes nothing', async () => {
    const { store, writes } = countingStore();
    const mod = await loadCounting(store, writes);
    const conv = () => conversation('h1', { kind: 'household' });
    mod.rememberThread(conv(), [message('m1'), message('m2')]);
    vi.advanceTimersByTime(500);
    expect(writes.n).toBe(1);
    const saved = store.get('rooftap.assistant.threads');

    // A poll: fresh objects, same data.
    mod.rememberThread(conv(), [message('m1'), message('m2')]);
    vi.advanceTimersByTime(500);
    expect(writes.n).toBe(1);
    expect(store.get('rooftap.assistant.threads')).toBe(saved);
  });

  it('a new message, a changed message or a changed order still writes', async () => {
    const { store, writes } = countingStore();
    const mod = await loadCounting(store, writes);
    mod.rememberThread(conversation('c1'), [message('m1')]);
    vi.advanceTimersByTime(500);

    mod.rememberThread(conversation('c1'), [message('m1'), message('m2')]);
    vi.advanceTimersByTime(500);
    expect(writes.n).toBe(2);

    const decided = { ...message('m2'), proposal: { items: [], state: 'confirmed' } } as AssistantMessage;
    mod.rememberThread(conversation('c1'), [message('m1'), decided]);
    vi.advanceTimersByTime(500);
    expect(writes.n).toBe(3);

    mod.rememberThread(conversation('c2'), [message('x')]);
    vi.advanceTimersByTime(500);
    expect(writes.n).toBe(4);
    // c1 is no longer the newest: remembering it moves it to the front, so it writes.
    mod.rememberThread(conversation('c1'), [message('m1'), decided]);
    vi.advanceTimersByTime(500);
    expect(writes.n).toBe(5);
    expect(mod.cachedConversations().length).toBe(2);
  });

  it('a changed conversation (last active, unread) still writes', async () => {
    const { store, writes } = countingStore();
    const mod = await loadCounting(store, writes);
    mod.rememberThread(conversation('c1'), [message('m1')]);
    vi.advanceTimersByTime(500);
    mod.rememberThread(conversation('c1', { last_active_at: '2026-10-21T08:00:00Z' }), [message('m1')]);
    vi.advanceTimersByTime(500);
    expect(writes.n).toBe(2);
  });
});

describe('sameJsonData', () => {
  it('compares parsed JSON by value', async () => {
    const { sameJsonData } = await load(new Map());
    expect(sameJsonData({ a: [1, { b: 'x' }], c: null }, { c: null, a: [1, { b: 'x' }] })).toBe(true);
    expect(sameJsonData([message('m1')], [message('m1')])).toBe(true);
    expect(sameJsonData([message('m1')], [message('m2')])).toBe(false);
    expect(sameJsonData([1, 2], [1, 2, 3])).toBe(false);
    expect(sameJsonData({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameJsonData({ a: 1, b: undefined }, { a: 1, c: undefined })).toBe(false);
    expect(sameJsonData([], {})).toBe(false);
    expect(sameJsonData(null, {})).toBe(false);
    expect(sameJsonData('1', 1)).toBe(false);
    expect(sameJsonData(null, null)).toBe(true);
  });
});
