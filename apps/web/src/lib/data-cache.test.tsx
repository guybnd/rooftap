// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORES, clear as clearStore, getAll, getMeta, putAll } from "@/lib/offline-store";
import { leaveDevice } from "@/lib/device-person-web";
import { DataCacheProvider, useDataCache } from "@/lib/data-cache";
import { readDataCacheSnapshot, writeDataCacheSnapshot } from "@/lib/legend/data-cache-snapshot";
import { FETCH_RETRY_DELAYS_MS, cacheScope, configureStoreEnvironment, resetCachePersonForTests, type Group } from '@homeup/core';

// FLUX-1549 fixed `fetchAll`'s auth-unavailable branch (data-cache.tsx:262-278,
// 402-412) so a network blip keeps the cached group instead of blanking every
// group.id-keyed section like a real sign-out. That fix was only unit-tested
// at the `isAuthUnavailable` leaf (packages/core/src/data/group-data.test.ts) — this file
// drives the same decision through `fetchAll` via `DataCacheProvider` itself,
// the caller that actually sequences the branch.

type QueryResult = { data: unknown; error: unknown };

const EMPTY: QueryResult = { data: [], error: null };

function makeQueryBuilder(defaultResult: QueryResult, singleResult?: QueryResult, maybeSingleResult?: QueryResult) {
  const builder: Record<string, unknown> = {
    select: vi.fn(() => builder),
    order: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    insert: vi.fn(() => builder),
    update: vi.fn(() => builder),
    upsert: vi.fn(() => builder),
    delete: vi.fn(() => builder),
    single: vi.fn(() => Promise.resolve(singleResult ?? defaultResult)),
    maybeSingle: vi.fn(() => Promise.resolve(maybeSingleResult ?? defaultResult)),
    then: (resolve: (v: QueryResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(defaultResult).then(resolve, reject),
  };
  return builder;
}

function makeSupabaseMock(opts: {
  getUser: () => Promise<unknown>;
  membership?: { group_id: string; role: string } | null;
  group?: Group | null;
  /** The group_members read fails while this says so. */
  membershipFails?: () => boolean;
}) {
  const { getUser, membership = null, group = null, membershipFails = () => false } = opts;

  const tableBuilders: Record<string, () => unknown> = {
    user_settings: () => makeQueryBuilder(EMPTY, undefined, { data: null, error: null }),
    group_members: () =>
      makeQueryBuilder(
        { data: [], error: null },
        undefined,
        membershipFails() ? { data: null, error: { message: "503" } } : { data: membership, error: null }
      ),
    // A fresh object per query, as a real response parses.
    groups: () => makeQueryBuilder(EMPTY, { data: group ? { ...group } : group, error: null }),
  };

  return {
    auth: { getUser, onAuthStateChange: authEvents.on },
    from: vi.fn((table: string) => (tableBuilders[table] ?? (() => makeQueryBuilder(EMPTY)))()),
    rpc: vi.fn(() => Promise.resolve({ data: [], error: null })),
    channel: vi.fn(() => {
      const channel: Record<string, unknown> = {
        on: vi.fn(() => channel),
        subscribe: vi.fn(() => channel),
      };
      return channel;
    }),
    removeChannel: vi.fn(),
  };
}

// `vi.mock` factories are hoisted above the rest of the file, so the mutable
// client must live behind a `vi.hoisted` box rather than a plain `let` —
// referencing an un-hoisted local from inside the factory is a vitest error.
const authEvents = vi.hoisted(() => {
  const box = { fire: (_event: string, _session: unknown) => {}, on: (cb: (event: string, session: unknown) => void) => ((box.fire = cb), { data: { subscription: { unsubscribe: () => {} } } }) };
  return box;
});
const mockClient = vi.hoisted(() => ({ current: null as ReturnType<typeof makeSupabaseMock> | null }));

const startPageAgain = vi.hoisted(() => vi.fn());
vi.mock("@/lib/device-person-web", async (original) => ({ ...(await original<typeof import("@/lib/device-person-web")>()), startPageAgain }));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => mockClient.current ?? { auth: { onAuthStateChange: authEvents.on } },
}));

// Core's realtime hook (HOUP-908) reads the client from the store environment.
configureStoreEnvironment({
  get supabase() {
    return mockClient.current;
  },
  keyValue: {
    getItem: (key: string) => localStorage.getItem(key),
    setItem: (key: string, value: string) => localStorage.setItem(key, value),
  },
} as never);

function fixtureGroup(id: string): Group {
  return {
    id,
    name: "Cached Group",
    created_by: "user-1",
    created_at: "2026-01-01T00:00:00.000Z",
    region: "AU",
    home_address: null,
    home_lat: null,
    home_lng: null,
    home_move_in_date: null,
    chosen_apartment_id: null,
  };
}

async function renderProvider() {
  let latest: ReturnType<typeof useDataCache> | undefined;
  function Probe() {
    latest = useDataCache();
    return null;
  }

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  await act(async () => {
    root.render(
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
    root,
    container,
    getValue: () => {
      if (!latest) throw new Error("DataCacheProvider never rendered the probe");
      return latest;
    },
  };
}

describe("DataCacheProvider auth-unavailable fallback (FLUX-1549 fetchAll seam)", () => {
  let roots: Root[] = [];

  beforeEach(async () => {
    localStorage.clear();
    await Promise.all(Object.values(STORES).map((store) => clearStore(store)));
    Object.defineProperty(navigator, "onLine", { value: true, writable: true, configurable: true });
    roots = [];
  });

  afterEach(() => {
    for (const root of roots) {
      act(() => root.unmount());
    }
    mockClient.current = null;
  });

  it("keeps the cached group when getUser resolves a retryable error (e.g. 503)", async () => {
    const cachedGroup = fixtureGroup("group-cached-a");
    await putAll(STORES.groups, [cachedGroup]);

    mockClient.current = makeSupabaseMock({
      getUser: () =>
        Promise.resolve({ data: { user: null }, error: { status: 503, message: "service unavailable" } }),
    });

    const { root, getValue } = await renderProvider();
    roots.push(root);

    expect(getValue().group).toEqual(cachedGroup);
  });

  it("keeps the cached group when getUser rejects (thrown fetch error)", async () => {
    const cachedGroup = fixtureGroup("group-cached-b");
    await putAll(STORES.groups, [cachedGroup]);

    mockClient.current = makeSupabaseMock({
      getUser: () => Promise.reject(new TypeError("Failed to fetch")),
    });

    const { root, getValue } = await renderProvider();
    roots.push(root);

    expect(getValue().group).toEqual(cachedGroup);
  });

  it("keeps the household on screen when its lookup fails, and picks up again by itself", async () => {
    const cachedGroup = fixtureGroup("group-cached-f");
    await putAll(STORES.groups, [cachedGroup]);
    const snapshot = { group: cachedGroup, groupMembers: [], memberProfiles: {}, userSettings: null, currentUserId: "user-1" };
    writeDataCacheSnapshot(snapshot);
    let failing = true;
    const renamed = { ...cachedGroup, name: "Renamed" };
    mockClient.current = makeSupabaseMock({
      getUser: () => Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
      membership: { group_id: cachedGroup.id, role: "owner" },
      group: renamed,
      membershipFails: () => failing,
    });

    const { root, getValue } = await renderProvider();
    roots.push(root);
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 200))));
    expect(getValue().group).toEqual(cachedGroup);
    expect(getValue().loading).toBe(false);
    expect(readDataCacheSnapshot()?.group).toEqual(cachedGroup);

    failing = false;
    await vi.waitFor(() => expect(getValue().group?.name).toBe("Renamed"), { timeout: FETCH_RETRY_DELAYS_MS[0] + 1500 });
  });

  it("clears the group on a clean no-session response (genuine sign-out)", async () => {
    const cachedGroup = fixtureGroup("group-cached-c");
    await putAll(STORES.groups, [cachedGroup]);
    writeDataCacheSnapshot({
      group: cachedGroup,
      groupMembers: [],
      memberProfiles: {},
      userSettings: null,
      currentUserId: "user-1",
    });

    mockClient.current = makeSupabaseMock({
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
    });

    const { root, getValue } = await renderProvider();
    roots.push(root);

    // The snapshot seed makes the mount's useLayoutEffect resolve `loading`
    // to false immediately (FLUX-150 cache-first paint), before the
    // loadFromOfflineStore().then(fetchAll) chain that actually clears the
    // group has resolved — so `renderProvider`'s loading-based wait isn't
    // enough here. Poll for the clear directly.
    const deadline = Date.now() + 2000;
    while (getValue().group !== null && Date.now() < deadline) {
      // eslint-disable-next-line no-await-in-loop
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    }

    expect(getValue().group).toBeNull();
  });

  it("populates the group for a real authenticated user", async () => {
    const remoteGroup = fixtureGroup("group-remote-d");

    mockClient.current = makeSupabaseMock({
      getUser: () => Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
      membership: { group_id: remoteGroup.id, role: "owner" },
      group: remoteGroup,
    });

    const { root, getValue } = await renderProvider();
    roots.push(root);

    expect(getValue().group).toEqual(remoteGroup);
    expect(getValue().currentUserId).toBe("user-1");
  });
  it("keeps the group's identity when a refetch brings the same data, so consumers that read it hold still", async () => {
    const remoteGroup = fixtureGroup("group-remote-e");
    mockClient.current = makeSupabaseMock({
      getUser: () => Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
      membership: { group_id: remoteGroup.id, role: "owner" },
      group: remoteGroup,
    });

    const { root, getValue } = await renderProvider();
    roots.push(root);
    const before = getValue();
    expect(before.group).toEqual(remoteGroup);

    await act(async () => {
      await before.refresh();
    });
    expect(getValue().group).toBe(before.group);
    expect(getValue().groupMembers).toBe(before.groupMembers);
    expect(getValue().memberProfiles).toBe(before.memberProfiles);
  });
});

// Two people, one browser (HOUP-1084, HOUP-1086).
describe("DataCacheProvider when someone else is signed in now", () => {
  const signedInAs = (id: string, group: Group) =>
    makeSupabaseMock({
      getUser: () => Promise.resolve({ data: { user: { id } }, error: null }),
      membership: { group_id: group.id, role: "member" },
      group,
    });
  const home = fixtureGroup("home");
  const drewFor = (id: string) =>
    writeDataCacheSnapshot({ group: home, groupMembers: [], memberProfiles: { [id]: { email: "x", name: id, avatar: null } }, userSettings: null, currentUserId: id });
  let root: Root | null = null;

  beforeEach(async () => {
    localStorage.clear();
    resetCachePersonForTests();
    startPageAgain.mockClear();
    await Promise.all(Object.values(STORES).map((store) => clearStore(store)));
    Object.defineProperty(navigator, "onLine", { value: true, writable: true, configurable: true });
  });
  afterEach(() => {
    act(() => root?.unmount());
    mockClient.current = null;
    resetCachePersonForTests();
  });

  it("forgets the last person's saved household and starts the page again", async () => {
    drewFor("ann");
    mockClient.current = signedInAs("ben", home);
    ({ root } = await renderProvider());
    await vi.waitFor(() => expect(startPageAgain).toHaveBeenCalledOnce());
    expect(readDataCacheSnapshot()).toBeNull();
    expect(cacheScope("home")).toBe("home.ben");
  });

  it("does not start again for the same person", async () => {
    drewFor("ann");
    mockClient.current = signedInAs("ann", home);
    const page = await renderProvider();
    root = page.root;
    await vi.waitFor(() => expect(readDataCacheSnapshot()?.memberProfiles).toEqual({}));
    expect(startPageAgain).not.toHaveBeenCalled();
    expect(cacheScope("home")).toBe("home");
  });

  it("drops a fetch that answers after they signed out", async () => {
    let answer = () => {};
    const signedIn = { data: { user: { id: "ann" } }, error: null };
    mockClient.current = makeSupabaseMock({ getUser: () => Promise.resolve(signedIn), membership: { group_id: home.id, role: "owner" }, group: home });
    const page = await renderProvider();
    root = page.root;
    await vi.waitFor(() => expect(readDataCacheSnapshot()?.currentUserId).toBe("ann"));

    mockClient.current = makeSupabaseMock({
      getUser: () => new Promise((resolve) => (answer = () => resolve(signedIn))),
      membership: { group_id: home.id, role: "owner" },
      group: { ...home, name: "Renamed" },
    });
    await act(async () => {
      const fetching = page.getValue().refresh();
      await leaveDevice();
      answer();
      await fetching;
    });
    expect(readDataCacheSnapshot()).toBeNull();
    expect(await getMeta("currentUserId")).toBeUndefined();
    expect(await getAll(STORES.groups)).toEqual([]);
    expect(page.getValue().group?.name).toBe("Cached Group");
    expect(localStorage.getItem("rooftap.device-person")).toBe("");
  });

  it("follows a sign-in as someone else in another tab", async () => {
    drewFor("ann");
    mockClient.current = signedInAs("ann", home);
    ({ root } = await renderProvider());
    await vi.waitFor(() => expect(readDataCacheSnapshot()?.memberProfiles).toEqual({}));
    mockClient.current = signedInAs("ben", home);
    await act(async () => authEvents.fire("SIGNED_IN", { user: { id: "ben" } }));
    await vi.waitFor(() => expect(startPageAgain).toHaveBeenCalledOnce());
  });
});
