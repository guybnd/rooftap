// HOUP-131: caller-seam coverage for `DataCacheProvider` (data-cache.tsx) —
// HOUP-96 covered nativeStoreEnvironment's pure leaves only; this drives the
// assembled provider itself through its snapshot-hydrate and offline-no-op
// paths with a mocked `fetchGroupData`, per apps/web's data-cache.test.tsx
// sibling pattern (mock the platform seams, not React itself). Mobile has no
// jsdom/testing-library wired (see vitest.config.ts) — `react-test-renderer`
// is enough here since DataCacheProvider renders no host components, only
// `Context.Provider` + children.
import * as React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group, UserSettings } from '@homeup/core';

const netInfoListeners = new Set<(state: { isConnected: boolean | null }) => void>();

vi.mock('@react-native-community/netinfo', () => ({
  default: {
    addEventListener: vi.fn((listener: (state: { isConnected: boolean | null }) => void) => {
      netInfoListeners.add(listener);
      return () => netInfoListeners.delete(listener);
    }),
  },
}));

// The retry-on-foreground effect listens to AppState; the real
// react-native module can't load in this node runner.
vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));

// data-cache.tsx imports `usePathname`/`useRouter` for its redirect-to-login
// effect. Left unmocked, importing the real `expo-router` pulls in
// react-native-safe-area-context, whose commonjs build ships untransformed
// .tsx that this suite's `environment: 'node'` runner cannot parse
// ("Unexpected token 'typeof'"). It's a platform seam like the others here,
// so it gets mocked rather than transformed — see vitest.config.ts on why
// this suite stays pure-logic. `./auth-redirect` needs no mock: it imports
// `useRouter` as a type only, which is erased.
const routerReplace = vi.fn();
vi.mock('expo-router', () => ({
  usePathname: () => '/',
  useRouter: () => ({ replace: routerReplace, push: vi.fn(), back: vi.fn() }),
}));

const fetchGroupData = vi.fn();
vi.mock('@homeup/core', async () => ({
  // The real sign-in gateway: it hands each call to the fake client below.
  // Only the gateway file, not all of core: loading the whole package on each
  // reset made the first test time out on the CI runner.
  authGateway: (await vi.importActual<typeof import('../../../../packages/core/src/auth/gateway')>('../../../../packages/core/src/auth/gateway')).authGateway,
  fetchGroupData,
  useStableState: (await vi.importActual<typeof import('../../../../packages/core/src/hooks/use-stable-state')>('../../../../packages/core/src/hooks/use-stable-state')).useStableState,
  createFetchRetry: (await vi.importActual<typeof import('../../../../packages/core/src/data/fetch-retry')>('../../../../packages/core/src/data/fetch-retry')).createFetchRetry,
  useGroupTableRealtime: vi.fn(),
  setModuleRows: vi.fn(),
  setAvailableModules: vi.fn(),
  setServerSchema: vi.fn(),
  setServerRelease: vi.fn(),
  serverReleaseFromConfig: vi.fn(() => ({ version: null, minAppRuntime: null, latestApp: null })),
  getModulesSnapshot: () => ({ rows: null, available: null }),
  setHouseholdCurrency: vi.fn(),
  setAppLocaleRegion: vi.fn(),
  setHouseholdMembers: vi.fn(),
  householdCurrency: () => 'AUD',
}));

const getStoredServer = vi.fn();
const fetchPublicConfig = vi.fn(() => Promise.reject(new Error('offline')));
vi.mock('./server-config', () => ({ getStoredServer, fetchPublicConfig }));

const getSupabaseClient = vi.fn();
const onSupabaseClientChange = vi.fn(() => () => {});
vi.mock('./supabase-client', () => ({ getSupabaseClient, onSupabaseClientChange }));

const arriveOnDevice = vi.fn(async (_who: string) => false);
const sessionStarted = vi.fn();
const hasLeftDevice = vi.fn((_who: string) => false);
vi.mock('./device-person-phone', () => ({ arriveOnDevice, hasLeftDevice, sessionStarted }));

const readDataCacheSnapshot = vi.fn();
const writeDataCacheSnapshot = vi.fn();
vi.mock('./legend/data-cache-snapshot', () => ({ readDataCacheSnapshot, writeDataCacheSnapshot }));

// The HOUP-193 resubscribe effect calls `supabase.auth.onAuthStateChange`
// directly (independent of `fetchGroupData`, which is mocked above) — every
// fakeClient handed to `getSupabaseClient` needs this shape or that effect
// throws on a real Supabase client's absence.
function fakeSupabaseClient(
  onAuthStateChange: (
    callback: (event: string) => void
  ) => { data: { subscription: { unsubscribe: () => void } } } = () => ({
    data: { subscription: { unsubscribe: vi.fn() } },
  })
) {
  return { __client: 'fake', auth: { onAuthStateChange } };
}

function fixtureGroup(id: string): Group {
  return {
    id,
    name: 'Cached Group',
    created_by: 'user-1',
    created_at: '2026-01-01T00:00:00.000Z',
    region: 'AU',
    home_address: null,
    home_lat: null,
    home_lng: null,
    home_move_in_date: null,
    chosen_apartment_id: null,
  };
}

const FETCH_RESULT_DEFAULTS = {
  authUnavailable: false,
  hasMembership: false,
  membership: null,
  group: null,
  groupMembers: [],
  memberProfiles: {},
  isGroupOwner: false,
  sentInvitations: [],
  pendingInvitations: null,
  userSettings: null as UserSettings | null,
  preliminaryScores: null,
};

async function renderProvider() {
  const { DataCacheProvider, useDataCache } = await import('./data-cache');
  let latest: ReturnType<typeof useDataCache> | undefined;
  function Probe() {
    latest = useDataCache();
    return null;
  }

  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <DataCacheProvider>
        <Probe />
      </DataCacheProvider>
    );
  });

  const deadline = Date.now() + 2000;
  while ((latest?.loading ?? true) && Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }

  return {
    renderer,
    getValue: () => {
      if (!latest) throw new Error('DataCacheProvider never rendered the probe');
      return latest;
    },
  };
}

async function waitUntil(predicate: () => boolean, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate() && Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

describe('DataCacheProvider', () => {
  let renderers: ReactTestRenderer[] = [];

  beforeEach(() => {
    vi.resetModules();
    netInfoListeners.clear();
    fetchGroupData.mockReset();
    getStoredServer.mockReset();
    getSupabaseClient.mockReset();
    onSupabaseClientChange.mockReset().mockReturnValue(() => {});
    readDataCacheSnapshot.mockReset().mockReturnValue(null);
    writeDataCacheSnapshot.mockReset();
    renderers = [];
  });

  afterEach(() => {
    for (const renderer of renderers) {
      act(() => renderer.unmount());
    }
  });

  it('offline-no-op path: no server configured skips fetchGroupData and stops loading', async () => {
    const cachedGroup = fixtureGroup('group-cached-offline');
    readDataCacheSnapshot.mockReturnValue({
      group: cachedGroup,
      userSettings: null,
      currentUserId: 'user-cached',
    });
    getStoredServer.mockResolvedValue(null);

    const { renderer, getValue } = await renderProvider();
    renderers.push(renderer);

    expect(fetchGroupData).not.toHaveBeenCalled();
    expect(getValue().loading).toBe(false);
    // clientReady never flips true (no server bound) — the exposed group
    // stays withheld even though the snapshot seeded internal state, guarding
    // against activating a group store before a Supabase client exists.
    expect(getValue().group).toBeNull();
    expect(getValue().currentUserId).toBe('user-cached');
  });

  it('snapshot-hydrate path: fetchGroupData populates the group and persists a fresh snapshot', async () => {
    readDataCacheSnapshot.mockReturnValue(null);
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    const fakeClient = fakeSupabaseClient();
    getSupabaseClient.mockReturnValue(fakeClient);

    const remoteGroup = fixtureGroup('group-remote');
    fetchGroupData.mockResolvedValue({
      ...FETCH_RESULT_DEFAULTS,
      currentUserId: 'user-1',
      hasMembership: true,
      group: remoteGroup,
    });

    const { renderer, getValue } = await renderProvider();
    renderers.push(renderer);

    expect(getSupabaseClient).toHaveBeenCalledWith({ supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' });
    expect(fetchGroupData).toHaveBeenCalledWith(fakeClient);
    expect(getValue().group).toEqual(remoteGroup);
    expect(getValue().currentUserId).toBe('user-1');
    expect(writeDataCacheSnapshot).toHaveBeenCalledWith({
      group: remoteGroup,
      userSettings: null,
      currentUserId: 'user-1',
      memberProfiles: {},
      groupMembers: [],
      preliminaryScores: undefined,
      isGroupOwner: false,
      groupModules: null,
      availableModules: null,
    });
  });

  it('failed fetch path: one dropped request retries quietly and never raises the error', async () => {
    readDataCacheSnapshot.mockReturnValue(null);
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient());
    const remoteGroup = fixtureGroup('group-after-retry');
    fetchGroupData
      .mockResolvedValueOnce({ ...FETCH_RESULT_DEFAULTS, currentUserId: 'user-1', fetchError: 'Network request failed' })
      .mockResolvedValue({ ...FETCH_RESULT_DEFAULTS, currentUserId: 'user-1', hasMembership: true, group: remoteGroup });

    const { renderer, getValue } = await renderProvider();
    renderers.push(renderer);

    expect(getValue().error).toBeNull();
    await waitUntil(() => fetchGroupData.mock.calls.length >= 2 && getValue().group !== null, 5000);
    expect(fetchGroupData).toHaveBeenCalledTimes(2);
    expect(getValue().group).toEqual(remoteGroup);
    expect(getValue().error).toBeNull();
  });

  it('cache-first path: a snapshot with a group paints without waiting on fetchGroupData', async () => {
    const cachedGroup = fixtureGroup('group-cached-first');
    readDataCacheSnapshot.mockReturnValue({
      group: cachedGroup,
      userSettings: null,
      currentUserId: 'user-cached',
    });
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient());
    // The network fetch never settles, as on a slow cold-start connection.
    fetchGroupData.mockReturnValue(new Promise(() => {}));

    const { renderer, getValue } = await renderProvider();
    renderers.push(renderer);

    expect(fetchGroupData).toHaveBeenCalled();
    expect(getValue().loading).toBe(false);
    expect(getValue().group).toEqual(cachedGroup);
  });

  it('authUnavailable path: keeps the snapshot-seeded group instead of clearing it', async () => {
    const cachedGroup = fixtureGroup('group-cached-authunavailable');
    readDataCacheSnapshot.mockReturnValue({
      group: cachedGroup,
      userSettings: null,
      currentUserId: 'user-cached',
    });
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient());
    fetchGroupData.mockResolvedValue({ ...FETCH_RESULT_DEFAULTS, authUnavailable: true });

    const { renderer, getValue } = await renderProvider();
    renderers.push(renderer);

    expect(getValue().loading).toBe(false);
    expect(getValue().group).toEqual(cachedGroup);
    expect(writeDataCacheSnapshot).not.toHaveBeenCalled();
  });

  it('SIGNED_IN re-fetch path (HOUP-193): an onAuthStateChange SIGNED_IN event re-runs fetchAll', async () => {
    readDataCacheSnapshot.mockReturnValue(null);
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });

    let authStateCallback: ((event: string) => void) | undefined;
    const onAuthStateChange = vi.fn((callback: (event: string) => void) => {
      authStateCallback = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient(onAuthStateChange));

    // Pre-sign-in fetch: modeled as `authUnavailable` (same as the
    // "authUnavailable path" test above) rather than a null `currentUserId` —
    // the latter drives DataCacheProvider's redirectToLogin()/useRouter()
    // branch, which isn't mocked in this file and is out of scope here; this
    // test targets only the HOUP-193 resubscribe-triggers-refetch glue.
    const postSignInGroup = fixtureGroup('group-post-signin');
    fetchGroupData
      .mockResolvedValueOnce({ ...FETCH_RESULT_DEFAULTS, authUnavailable: true })
      .mockResolvedValueOnce({
        ...FETCH_RESULT_DEFAULTS,
        currentUserId: 'user-1',
        hasMembership: true,
        group: postSignInGroup,
      });

    const { renderer, getValue } = await renderProvider();
    renderers.push(renderer);

    expect(fetchGroupData).toHaveBeenCalledTimes(1);
    expect(getValue().currentUserId).toBeNull();
    expect(getValue().group).toBeNull();

    // The mount-once fetchAll() above ran before sign-in; the resubscribe
    // effect binds `onAuthStateChange` asynchronously (behind its own
    // getStoredServer()/getSupabaseClient() calls), so wait for it before
    // firing the SIGNED_IN event.
    await waitUntil(() => authStateCallback !== undefined);

    await act(async () => {
      authStateCallback?.('SIGNED_IN');
    });
    await waitUntil(() => fetchGroupData.mock.calls.length >= 2);

    expect(getValue().currentUserId).toBe('user-1');
    expect(getValue().group).toEqual(postSignInGroup);
  });

  it('draws no household between two people of the same one (HOUP-1084), so no list stays the last person\'s', async () => {
    const home = fixtureGroup('group-shared');
    readDataCacheSnapshot.mockReturnValue({ group: home, userSettings: null, currentUserId: 'user-1' });
    getStoredServer.mockResolvedValue({ origin: 'https://example.test', isOfficial: false, config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' } });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient());
    fetchGroupData.mockResolvedValue({ ...FETCH_RESULT_DEFAULTS, currentUserId: 'user-2', hasMembership: true, group: { ...home } });
    arriveOnDevice.mockResolvedValueOnce(true);

    const { DataCacheProvider, useDataCache } = await import('./data-cache');
    const drawn: string[] = [];
    function Probe() {
      const { group, currentUserId } = useDataCache();
      React.useEffect(() => void drawn.push(`${group?.id ?? 'none'} ${currentUserId ?? 'nobody'}`), [group, currentUserId]);
      return null;
    }
    await act(async () => void renderers.push(create(<DataCacheProvider><Probe /></DataCacheProvider>)));
    await waitUntil(() => drawn.at(-1) === 'group-shared user-2');
    expect(drawn.slice(-2)).toEqual(['none nobody', 'group-shared user-2']);
  });

  it('drops a fetch that answers after they signed out, and fetches at their next sign-in', async () => {
    const home = fixtureGroup('group-left');
    getStoredServer.mockResolvedValue({ origin: 'https://example.test', isOfficial: false, config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' } });
    let fire: ((event: string, session: { user: { id: string } } | null) => void) | undefined;
    getSupabaseClient.mockReturnValue(
      fakeSupabaseClient(((callback: typeof fire) => {
        fire = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }) as never)
    );
    const theirs = { ...FETCH_RESULT_DEFAULTS, currentUserId: 'user-1', hasMembership: true, group: home };
    fetchGroupData.mockResolvedValueOnce(theirs);
    const { renderer, getValue } = await renderProvider();
    renderers.push(renderer);
    await waitUntil(() => fire !== undefined);
    expect(getValue().group).toEqual(home);

    let answer: (r: unknown) => void = () => {};
    fetchGroupData.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    writeDataCacheSnapshot.mockClear();
    await act(async () => {
      const fetching = getValue().refresh();
      await new Promise((resolve) => setTimeout(resolve, 0));
      hasLeftDevice.mockReturnValue(true);
      fire?.('SIGNED_OUT', null);
      answer(theirs);
      await fetching;
    });
    expect(getValue().group).toBeNull();
    expect(getValue().currentUserId).toBeNull();
    expect(writeDataCacheSnapshot).not.toHaveBeenCalled();

    hasLeftDevice.mockReturnValue(false);
    fetchGroupData.mockResolvedValueOnce(theirs);
    await act(async () => fire?.('SIGNED_IN', { user: { id: 'user-1' } }));
    expect(sessionStarted).toHaveBeenLastCalledWith('user-1', 'SIGNED_IN');
    await waitUntil(() => getValue().group !== null);
    expect(getValue().group).toEqual(home);
  });

  it('cold start (HOUP-965): the same user\'s session coming back does not fetch the household again', async () => {
    readDataCacheSnapshot.mockReturnValue({ group: fixtureGroup('group-same-user'), userSettings: null, currentUserId: 'user-1' });
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    let authStateCallback: ((event: string, session: { user: { id: string } } | null) => void) | undefined;
    const onAuthStateChange = vi.fn((callback: (event: string, session: { user: { id: string } } | null) => void) => {
      authStateCallback = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient(onAuthStateChange));
    fetchGroupData.mockResolvedValue({ ...FETCH_RESULT_DEFAULTS, currentUserId: 'user-1', hasMembership: true, group: fixtureGroup('group-same-user') });

    const { renderer } = await renderProvider();
    renderers.push(renderer);
    await waitUntil(() => authStateCallback !== undefined);
    expect(fetchGroupData).toHaveBeenCalledTimes(1);

    await act(async () => authStateCallback?.('SIGNED_IN', { user: { id: 'user-1' } }));
    expect(fetchGroupData).toHaveBeenCalledTimes(1);

    await act(async () => authStateCallback?.('SIGNED_IN', { user: { id: 'user-2' } }));
    await waitUntil(() => fetchGroupData.mock.calls.length >= 2);
    expect(fetchGroupData).toHaveBeenCalledTimes(2);

    // After a sign-out, the same user signing in again fetches.
    await act(async () => authStateCallback?.('SIGNED_OUT', null));
    await act(async () => authStateCallback?.('SIGNED_IN', { user: { id: 'user-2' } }));
    await waitUntil(() => fetchGroupData.mock.calls.length >= 3);
    expect(fetchGroupData).toHaveBeenCalledTimes(3);
  });
  it('a fetch that brings the same household keeps every value as it was, so consumers do not draw again', async () => {
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient());
    // Each fetch parses fresh objects, as the network does.
    const result = () =>
      JSON.parse(
        JSON.stringify({
          ...FETCH_RESULT_DEFAULTS,
          currentUserId: 'user-1',
          hasMembership: true,
          group: fixtureGroup('group-1'),
          groupMembers: [{ user_id: 'user-1', role: 'owner' }],
          memberProfiles: { 'user-1': { email: 'a@b.c', name: 'A', avatar: null } },
          sentInvitations: [{ id: 'inv-1' }],
          pendingInvitations: [],
          userSettings: { user_id: 'user-1', hidden_sections: [] },
          preliminaryScores: [{ apartment_id: 'a1', score: 3 }],
        })
      );
    fetchGroupData.mockImplementation(async () => result());

    const { renderer, getValue } = await renderProvider();
    renderers.push(renderer);
    await waitUntil(() => getValue().group !== null);
    const before = getValue();

    await act(async () => {
      await before.refresh();
    });
    expect(fetchGroupData).toHaveBeenCalledTimes(2);
    // The memoised value itself holds, so no useDataCache() consumer draws again.
    expect(getValue()).toBe(before);
  });

  it('cold start (HOUP-965): SIGNED_IN while the first fetch runs waits for it, and fetches again only for someone else', async () => {
    // No snapshot: nobody is known until the first fetch answers.
    readDataCacheSnapshot.mockReturnValue(null);
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    let authStateCallback: ((event: string, session: { user: { id: string } } | null) => void) | undefined;
    const onAuthStateChange = vi.fn((callback: (event: string, session: { user: { id: string } } | null) => void) => {
      authStateCallback = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient(onAuthStateChange));
    let answerFirst!: () => void;
    const userOne = { ...FETCH_RESULT_DEFAULTS, currentUserId: 'user-1', hasMembership: true, group: fixtureGroup('group-1') };
    fetchGroupData
      .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = () => resolve(userOne))))
      .mockResolvedValue(userOne);

    const { DataCacheProvider } = await import('./data-cache');
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <DataCacheProvider>
          <></>
        </DataCacheProvider>
      );
    });
    renderers.push(renderer);
    await waitUntil(() => authStateCallback !== undefined && fetchGroupData.mock.calls.length === 1);

    // Session recovery fires SIGNED_IN for the same user while the first fetch is still out.
    await act(async () => authStateCallback?.('SIGNED_IN', { user: { id: 'user-1' } }));
    await act(async () => answerFirst());
    await waitUntil(() => false, 50);
    expect(fetchGroupData).toHaveBeenCalledTimes(1);

    // A different user does fetch.
    await act(async () => authStateCallback?.('SIGNED_IN', { user: { id: 'user-2' } }));
    await waitUntil(() => fetchGroupData.mock.calls.length >= 2);
    expect(fetchGroupData).toHaveBeenCalledTimes(2);
  });
  it('a hung fetch (HOUP-965): another user signing in does not wait on it', async () => {
    readDataCacheSnapshot.mockReturnValue({ group: fixtureGroup('group-1'), userSettings: null, currentUserId: 'user-1' });
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    let authStateCallback: ((event: string, session: { user: { id: string } } | null) => void) | undefined;
    const onAuthStateChange = vi.fn((callback: (event: string, session: { user: { id: string } } | null) => void) => {
      authStateCallback = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient(onAuthStateChange));
    const userTwo = { ...FETCH_RESULT_DEFAULTS, currentUserId: 'user-2', hasMembership: true, group: fixtureGroup('group-2') };
    fetchGroupData.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue(userTwo);

    const { renderer } = await renderProvider();
    renderers.push(renderer);
    await waitUntil(() => authStateCallback !== undefined && fetchGroupData.mock.calls.length === 1);

    await act(async () => authStateCallback?.('SIGNED_IN', { user: { id: 'user-2' } }));
    await waitUntil(() => fetchGroupData.mock.calls.length >= 2);
    expect(fetchGroupData).toHaveBeenCalledTimes(2);
  });

  it('a hung fetch (HOUP-965): the same user signing in waits a bounded time, then fetches anyway', async () => {
    readDataCacheSnapshot.mockReturnValue(null);
    getStoredServer.mockResolvedValue({
      origin: 'https://example.test',
      isOfficial: false,
      config: { supabaseUrl: 'https://x.test', supabaseAnonKey: 'anon-key' },
    });
    let authStateCallback: ((event: string, session: { user: { id: string } } | null) => void) | undefined;
    const onAuthStateChange = vi.fn((callback: (event: string, session: { user: { id: string } } | null) => void) => {
      authStateCallback = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    getSupabaseClient.mockReturnValue(fakeSupabaseClient(onAuthStateChange));
    const userOne = { ...FETCH_RESULT_DEFAULTS, currentUserId: 'user-1', hasMembership: true, group: fixtureGroup('group-1') };
    fetchGroupData.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue(userOne);

    const { DataCacheProvider, SIGN_IN_FETCH_WAIT_MS } = await import('./data-cache');
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <DataCacheProvider>
          <></>
        </DataCacheProvider>
      );
    });
    renderers.push(renderer);
    await waitUntil(() => authStateCallback !== undefined && fetchGroupData.mock.calls.length === 1);

    vi.useFakeTimers();
    try {
      await act(async () => authStateCallback?.('SIGNED_IN', { user: { id: 'user-1' } }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SIGN_IN_FETCH_WAIT_MS - 100);
      });
      expect(fetchGroupData).toHaveBeenCalledTimes(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(fetchGroupData).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
