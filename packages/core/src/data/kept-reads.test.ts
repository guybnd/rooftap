import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureLocalPrefs } from '../local-prefs';
import { listEntityComments, summarizeEntityCommentsBulk } from '../comments';
import { listDocumentsForEntity } from '../modules/documents/documents';
import { KEPT_ITEM_READS, answered, clearKeptAnswers, freshRead, keepAnswer, keepEntries, keptAnswer, keptEntries, keptRead, onKeptRefresh } from './kept-reads';
import { signedOrKept } from './kept-links';
import { setCachePerson } from './cache-person';
import { clearServerReads } from './use-server-read';
import { resetReachForTests, setDeviceOnline } from './reach';

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
});
afterEach(() => {
  configureLocalPrefs(null);
  resetReachForTests();
});

/** A client whose every query gives this answer. */
const client = (result: unknown) => {
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, key) => (key === 'then' ? (ok: (v: unknown) => void) => Promise.resolve(result).then(ok) : () => chain),
  });
  return { from: () => chain } as never;
};
const failed = client({ data: null, error: { message: 'Failed to fetch' } });

describe('kept reads', () => {
  it('a failed answer throws, never reads as empty', () => {
    expect(() => answered({ data: null, error: { message: 'x' } })).toThrow('x');
    expect(answered({ data: null, error: null })).toEqual([]);
  });

  it('a failed read gives the last answer, or throws with none', async () => {
    await expect(keptRead('a', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    await keptRead('a', async () => [1]);
    await expect(keptRead('a', () => Promise.reject(new Error('no')))).resolves.toEqual([1]);
  });

  it('out of reach it answers at once from the device, without waiting for the read', async () => {
    keepAnswer('b', ['saved']);
    setDeviceOnline(false);
    const read = vi.fn(() => new Promise<string[]>(() => {}));
    await expect(keptRead('b', read)).resolves.toEqual(['saved']);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps a capped number, and a sign-out removes every one', () => {
    for (let i = 0; i <= KEPT_ITEM_READS; i++) keepAnswer(`k${i}`, i);
    expect(keptAnswer('k0')).toBeUndefined();
    expect(keptAnswer(`k${KEPT_ITEM_READS}`)).toBe(KEPT_ITEM_READS);
    clearServerReads();
    expect(kept.size).toBe(0);
  });

  it('comments, comment lines and linked files stay when their read fails', async () => {
    const target = { table: 'household_task_comments', fkColumn: 'household_task_id', entityId: 't1' };
    const row = { id: 'c1', user_id: 'u', content: 'Bring keys', created_at: '2026-12-01T00:00:00Z', household_task_id: 't1' };
    await expect(listEntityComments(failed, target)).rejects.toThrow();
    const online = client({ data: [row], error: null, count: 1 });
    await listEntityComments(online, target);
    await summarizeEntityCommentsBulk(online, target.table, target.fkColumn, ['t1', 't2']);
    expect(await listEntityComments(failed, target)).toEqual([row]);
    expect(Object.keys(await summarizeEntityCommentsBulk(failed, target.table, target.fkColumn, ['t1', 't2']))).toEqual(['t1']);
    const doc = { id: 'd1', title: 'Lease', deleted: false };
    await listDocumentsForEntity(client({ data: [{ documents: doc }], error: null }), 'household_task', 't1');
    expect(await listDocumentsForEntity(failed, 'household_task', 't1')).toEqual([doc]);
  });

  /** A read that answers when told to. */
  const held = <T,>() => {
    let answer: (value: T) => void = () => {};
    const promise = new Promise<T>((r) => (answer = r));
    return { read: () => promise, answer: (value: T) => answer(value) };
  };

  it('an answer that lands after a sign-out is not kept', async () => {
    const late = held<string>();
    const reading = keptRead('mine', late.read);
    clearKeptAnswers();
    late.answer('private');
    await expect(reading).resolves.toBe('private');
    expect(kept.size).toBe(0);
  });

  it('the next person never gets the last one\'s answers', async () => {
    setCachePerson('ann');
    const late = held<string>();
    const reading = keptRead('late', late.read);
    keepAnswer('files', ['ann']);
    setCachePerson('bo');
    late.answer('ann');
    await reading;
    expect(keptAnswer('files')).toBeUndefined();
    expect(keptAnswer('late')).toBeUndefined();
    setCachePerson('ann');
    expect(keptAnswer('files')).toEqual(['ann']);
    expect(keptAnswer('late')).toBeUndefined();
  });

  it('an older read that lands last does not replace the newer answer', async () => {
    const old = held<number>();
    const first = keptRead('order', old.read);
    await keptRead('order', async () => 2);
    old.answer(1);
    // Nor on screen: whoever asked first gets the newer one too.
    await expect(first).resolves.toBe(2);
    expect(keptAnswer('order')).toBe(2);
  });

  it('a change made here wins over a read that was already on its way', async () => {
    const before = held<string>();
    const reading = freshRead('shop', before.read);
    keepAnswer('shop', 'closed');
    before.answer('open');
    await expect(reading).resolves.toBe('closed');
    await expect(freshRead('shop', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
  });

  it('says so when a newer answer replaced the one it handed out, and only then', async () => {
    const seen: string[] = [];
    const stop = onKeptRefresh((key) => seen.push(key));
    keepAnswer('r', 1);
    setDeviceOnline(false);
    await keptRead('r', async () => 1);
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([]);
    expect(await keptRead('r', async () => 2)).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual(['r']);
    stop();
  });

  it('the cap drops what was not written for longest, not what was added first', () => {
    for (let i = 0; i < KEPT_ITEM_READS; i++) keepAnswer(`k${i}`, i);
    keepAnswer('k0', 'again');
    keepAnswer('new', 1);
    expect(keptAnswer('k0')).toBe('again');
    expect(keptAnswer('k1')).toBeUndefined();
    keepEntries('map', Object.fromEntries(Array.from({ length: KEPT_ITEM_READS }, (_, i) => [`e${i}`, i])));
    keepEntries('map', { e0: 0 });
    keepEntries('map', { extra: 1 });
    expect(keptEntries('map', ['e0', 'e1', 'extra'])).toEqual({ e0: 0, extra: 1 });
  });

  it('a photo link that could not be signed keeps its last one, and out of reach none is waited for', async () => {
    const links = (map: Record<string, string>) => signedOrKept('links', ['a', 'b'], async () => new Map(Object.entries(map)));
    await links({ a: 'https://a', b: 'https://b' });
    expect(Object.fromEntries(await links({ a: '', b: 'https://b2' }))).toEqual({ a: 'https://a', b: 'https://b2' });
    setDeviceOnline(false);
    const waiting = signedOrKept('links', ['a'], () => new Promise(() => {}));
    expect(Object.fromEntries(await waiting)).toEqual({ a: 'https://a' });
    // Links just made are used as they are: each new one differs, so asking again would never end.
    const sign = vi.fn(async () => new Map([['a', 'https://a3'], ['b', 'https://b3']]));
    await signedOrKept('links', ['a', 'b'], sign);
    expect(sign).not.toHaveBeenCalled();
  });
});
