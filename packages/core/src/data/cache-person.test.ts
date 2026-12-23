// Two people of one home on one browser or phone (HOUP-1084). Each case is
// what the second person saw, sent or missed before copies were kept apart.
import { syncState, when } from '@legendapp/state';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_SNAPSHOT_KEY, cachePerson, cacheScope, resetCachePersonForTests, setCachePerson } from './cache-person';
import { createGroupStore, reconcileHiddenRows, type SyncedRow } from './create-group-store';
import { configureStoreEnvironment } from './store-environment';

interface Row extends SyncedRow {
  title: string;
}

const device = new Map<string, string>();
const scopes: string[] = [];
const pushed: { as: string | null; id: string }[] = [];
const removed: string[] = [];
let session: string | null = 'ann';

const at = '2026-12-01T00:00:00Z';
const row = (id: string, title: string): Row => ({ id, group_id: 'g', title, deleted: false, created_at: at, updated_at: at }) as Row;
/** What row-level security lets each person read. */
const readable = (who: string | null): Row[] => (who ? [row('shared', 'Bins'), who === 'ann' ? row('ann-1', "Ann's surprise") : row('ben-1', "Ben's surprise")] : []);

function from() {
  let id = '';
  let answer: () => unknown = () => ({ data: readable(session), error: null });
  const builder = {
    select: () => builder,
    eq: (column: string, value: string) => {
      if (column === 'id') id = value;
      return builder;
    },
    gt: () => builder,
    order: () => builder,
    limit: () => builder,
    upsert: (input: Row) => {
      answer = () => {
        pushed.push({ as: session, id: input.id });
        return { data: [{ ...input, created_at: at, updated_at: at }], error: null };
      };
      return builder;
    },
    update: (patch: Partial<Row>) => {
      answer = () => {
        pushed.push({ as: session, id });
        return { data: [{ ...readable(session).find((r) => r.id === id), ...patch, updated_at: at }], error: null };
      };
      return builder;
    },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
  };
  return builder;
}

const open: { topic: string }[] = [];
const channel = (topic: string) => {
  const c = { topic: `realtime:${topic}`, on: () => c, subscribe: () => c, unsubscribe: () => {} };
  open.push(c);
  return c;
};

const signIn = (who: string) => {
  session = who;
  return setCachePerson(who);
};
const titles = async (store$: ReturnType<ReturnType<typeof createGroupStore<Row>>>) => {
  store$.get();
  await when(() => syncState(store$).isLoaded.get());
  return Object.values(store$.peek() ?? {}).map((r) => r.title);
};

beforeEach(() => {
  device.clear();
  scopes.length = pushed.length = removed.length = open.length = 0;
  resetCachePersonForTests();
  configureStoreEnvironment({
    supabase: { from, channel, auth: { getSession: async () => ({ data: { session: session ? { user: { id: session } } : null }, error: null }) }, getChannels: () => open, removeChannel: (c: { topic: string }) => removed.push(c.topic) } as never,
    getPersistConfig: (_name, scope) => {
      scopes.push(scope);
      return {};
    },
    isOnline: () => true,
    isForeground: () => true,
    subscribeReconnect: () => () => {},
    subscribeForeground: () => () => {},
    keyValue: { getItem: (k) => device.get(k) ?? null, setItem: (k, v) => void device.set(k, v) },
    randomUUID: () => 'id',
  });
});

describe('the name of a saved copy', () => {
  it('stays the household for the person on the device at the update, and is their own for anyone else', () => {
    device.set(DATA_SNAPSHOT_KEY, JSON.stringify({ currentUserId: 'ann' }));
    expect(cacheScope('g')).toBe('g');
    setCachePerson('ben');
    device.set(DATA_SNAPSHOT_KEY, JSON.stringify({ currentUserId: 'ben' }));
    expect(cacheScope('g')).toBe('g.ben');
    // A new start of the app, with Ben's snapshot: the old copies are still Ann's.
    resetCachePersonForTests();
    expect(cacheScope('g')).toBe('g.ben');
    setCachePerson('ann');
    expect(cacheScope('g')).toBe('g');
  });

  it('is each person their own on a device nobody was signed in to', () => {
    setCachePerson('ann');
    expect(cacheScope('g')).toBe('g.ann');
    setCachePerson('ben');
    expect(cacheScope('g')).toBe('g.ben');
  });
});

describe('two people, one device', () => {
  it('gives each their own rows, and neither the other one\'s', async () => {
    const tasks$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks' });
    signIn('ann');
    expect(await titles(tasks$('g'))).toEqual(['Bins', "Ann's surprise"]);
    expect(signIn('ben')).toBe(true);
    expect(await titles(tasks$('g'))).toEqual(['Bins', "Ben's surprise"]);
    expect(scopes).toEqual(['g.ann', 'g.ben']);
  });

  it('closes the first person\'s live channels, and none of the others', async () => {
    const tasks$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks' });
    signIn('ann');
    await titles(tasks$('g'));
    await vi.waitFor(() => expect(open.some((c) => c.topic.includes('LS_'))).toBe(true));
    open.push({ topic: 'realtime:rt:group_modules:g' });
    signIn('ben');
    expect(removed.length).toBeGreaterThan(0);
    expect(removed.every((topic) => topic.includes('LS_'))).toBe(true);
  });

  it('never sends the first person\'s change under the second one\'s session', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const tasks$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks' });
    signIn('ann');
    const anns$ = tasks$('g');
    await titles(anns$);
    signIn('ben');
    (anns$ as unknown as Record<string, { set(v: Row): void }>)['late'].set({ ...row('late', 'Typed by Ann'), created_at: null, updated_at: null } as unknown as Row);
    await titles(tasks$('g'));
    await new Promise((r) => setTimeout(r, 50));
    expect(pushed).toEqual([]);
    warn.mockRestore();
  });

  // The session changes first (another tab, a sign-in under way); the app hears of it later.
  describe('before the app knows who arrived', () => {
    const open$ = async () => {
      const tasks$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks', privateRows: true });
      signIn('ann');
      const store$ = tasks$('g');
      await titles(store$);
      return store$;
    };
    const edit = (store$: Awaited<ReturnType<typeof open$>>) =>
      (store$ as unknown as Record<string, { title: { set(v: string): void } }>)['ann-1'].title.set('Edited by Ann');
    const settle = () => new Promise((r) => setTimeout(r, 50));
    beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));

    it.each([['someone else is signed in', 'ben'], ['nobody is signed in', null]])('keeps a change here while %s, and sends it when its maker is back', async (_when, other) => {
      const store$ = await open$();
      session = other;
      edit(store$);
      await settle();
      expect(cachePerson()).toBe('ann');
      expect(pushed).toEqual([]);
      session = 'ann';
      await vi.waitFor(() => expect(pushed).toEqual([{ as: 'ann', id: 'ann-1' }]), { timeout: 3000 });
    });

    it('lets none of the other person\'s rows into this copy, and takes none of its own out', async () => {
      const store$ = await open$();
      session = 'ben';
      void syncState(store$).sync();
      await reconcileHiddenRows({ supabase: { from, auth: {} } as never }, 'household_tasks', 'g', store$);
      await settle();
      expect(await titles(store$)).toEqual(['Bins', "Ann's surprise"]);
    });
  });
});
