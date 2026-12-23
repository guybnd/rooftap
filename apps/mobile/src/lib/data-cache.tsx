// HOUP-86: native counterpart of apps/web's src/lib/data-cache.tsx — a slim
// group/identity provider over the platform-agnostic fetchGroupData(). Public
// shape is a subset of web's DataCache (group, currentUserId, userSettings,
// loading, isOnline, refresh) so ported screens (HOUP-81/82) import an
// identical useDataCache() hook.
//
// Deliberately resolves its own server config + Supabase client (mirroring
// app/index.tsx's own getStoredServer()/getSupabaseClient() pairing) rather
// than reading getStoreEnvironment().supabase directly — this provider can
// mount before app/index.tsx's cold-boot effect has primed that singleton,
// and getStoredServer() works fine offline, so self-priming keeps this
// correct regardless of mount order and no-ops cleanly (loading=false, no
// throw) on the first-run picker/login screens where no server is stored yet.
import { authGateway, saveSetting } from "@homeup/core";
import * as React from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useRouter } from 'expo-router';
import { currentPath } from '@/lib/route-now';
import {
  fetchGroupData,
  getModulesSnapshot,
  setAvailableModules,
  setServerSchema,
  setServerRelease,
  serverReleaseFromConfig,
  setModuleRows,
  setAppLocaleRegion,
  setHouseholdCurrency,
  setHouseholdMembers,
  householdCurrency,
  useStableState,
  type ApartmentPreliminaryScore,
  type Group,
  type GroupMember,
  type GroupInvitation,
  type UserSettings,
} from '@homeup/core';
import { redirectToLogin } from './auth-redirect';
import { arriveOnDevice, sessionStarted } from './device-person-phone';
import { fetchPublicConfig, getStoredServer } from './server-config';
import { markServerReleaseFresh } from './server-release-refresh';
import { getSupabaseClient, onSupabaseClientChange } from './supabase-client';
import { readDataCacheSnapshot, writeDataCacheSnapshot } from './legend/data-cache-snapshot';
import { useGroupTableRealtime } from '@homeup/core';

// Quiet retries after a failed household fetch, before the banner shows.
const FETCH_RETRY_DELAYS_MS = [2_000, 6_000, 15_000];
/** How long a sign-in event waits on the same user's running fetch before it fetches anyway. */
export const SIGN_IN_FETCH_WAIT_MS = 10_000;

interface DataCache {
  group: Group | null;
  currentUserId: string | null;
  userSettings: UserSettings | null;
  // HOUP-78: fetchGroupData() already fetches apartment_preliminary_scores
  // (a raw table, not a Legend store — mirrors web's data-cache.tsx exactly)
  // for every caller; this just surfaces it the same way memberProfiles was
  // promoted in HOUP-83. null-on-fetch-error means "keep whatever's painted".
  preliminaryScores: ApartmentPreliminaryScore[];
  // HOUP-83: pass-through of fetchGroupData()'s memberProfiles — web's
  // useDataCache() already exposes this (for "uploaded by X" lines); native
  // dropped it in HOUP-86, undetected until Documents needed it.
  memberProfiles: Record<string, { email: string; name: string | null; avatar: string | null }>;
  // HOUP-84: admin/identity fields (group-manager, users-manager, invitations)
  // — fetchGroupData() already returns these; only live-state, not persisted
  // to the cold-boot snapshot below (admin screens need network anyway).
  groupMembers: GroupMember[];
  isGroupOwner: boolean;
  pendingInvitations: GroupInvitation[];
  sentInvitations: GroupInvitation[];
  loading: boolean;
  isOnline: boolean;
  // HOUP-178: set when fetchGroupData() reports a genuine query failure
  // (membership lookup, group auto-create, or the member-profiles RPC) —
  // distinct from a legitimate "no group" result. Screens should surface
  // this with a Retry (call refresh()) rather than treat group: null as fact.
  error: string | null;
  refresh: () => Promise<void>;
  /** Change this user's settings row: applied here at once (so the tab bar
      and the (tabs) navigator follow a long-press slot pick without a
      network round trip), then upserted in the background. */
  updateUserSettings: (patch: Partial<Pick<UserSettings, 'hidden_sections' | 'section_order'>>) => Promise<void>;
}

const DataCacheContext = React.createContext<DataCache>({
  group: null,
  currentUserId: null,
  userSettings: null,
  preliminaryScores: [],
  memberProfiles: {},
  groupMembers: [],
  isGroupOwner: false,
  pendingInvitations: [],
  sentInvitations: [],
  loading: true,
  isOnline: true,
  error: null,
  refresh: async () => {},
  updateUserSettings: async () => {},
});

export function useDataCache() {
  return React.useContext(DataCacheContext);
}

export function DataCacheProvider({ children }: { children: React.ReactNode }) {
  const [snapshot] = React.useState(() => {
    const snap = readDataCacheSnapshot();
    // Modules (.docs/modules.md): seed the shared modules store before any
    // screen renders, so switched-off modules never flash in on a cold start.
    // Safe during render: nothing below this provider has subscribed yet.
    setModuleRows(snap?.groupModules ?? null);
    setAvailableModules(snap?.availableModules ?? null);
    setServerSchema(snap?.serverSchema);
    setHouseholdCurrency(householdCurrency(snap?.group));
    setAppLocaleRegion(snap?.group?.region);
    return snap;
  });
  const [group, setGroup] = useStableState<Group | null>(snapshot?.group ?? null);
  // Money formatting everywhere reads the shared currency store (core
  // currency.ts): set it before the screens below render, notify after.
  setHouseholdCurrency(householdCurrency(group), { notify: false });
  // Shown dates follow the household region (core locale.ts), set the same way.
  setAppLocaleRegion(group?.region);
  React.useEffect(() => setHouseholdCurrency(householdCurrency(group)), [group]);
  const [currentUserId, setCurrentUserId] = React.useState<string | null>(snapshot?.currentUserId ?? null);
  const [userSettings, setUserSettings] = useStableState<UserSettings | null>(snapshot?.userSettings ?? null);
  const [preliminaryScores, setPreliminaryScores] = useStableState<ApartmentPreliminaryScore[]>([]);
  // Kept in the snapshot like web's, so names show on a cold start instead of "Former member".
  const [memberProfiles, setMemberProfiles] = useStableState<DataCache['memberProfiles']>(snapshot?.memberProfiles ?? {});
  const [groupMembers, setGroupMembers] = useStableState<GroupMember[]>(snapshot?.groupMembers ?? []);
  const [isGroupOwner, setIsGroupOwner] = React.useState(false);
  const [pendingInvitations, setPendingInvitations] = useStableState<GroupInvitation[]>([]);
  const [sentInvitations, setSentInvitations] = useStableState<GroupInvitation[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [isOnline, setIsOnline] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  // Cold-boot race guard: the snapshot restores `group` synchronously, but the
  // Supabase client binds asynchronously (SecureStore read). If a screen sees a
  // real group.id before the client is bound, activating any group store throws
  // mid-render (getCurrentSupabaseClient fail-fast), which manifests as
  // hooks-order/useCallback-size errors. Withhold `group` until the client exists.
  const [clientReady, setClientReady] = React.useState(false);
  const fetched = React.useRef(false);
  // The user the household was last fetched for (the snapshot's until the first fetch); none after a sign-out.
  // Session recovery on a cold start fires SIGNED_IN for the same user while the first fetch runs:
  // a second full fetch for the same user only redrew every screen again (HOUP-965).
  const fetchedFor = React.useRef<string | null>(snapshot?.currentUserId ?? null);
  // A failed household fetch is usually a dropped request (the phone woke up,
  // switched networks, or the radio was still waking). Try again quietly a few
  // times before showing the banner, so one blip does not leave it up for good.
  const failedFetches = React.useRef(0);
  const retryTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchAllRef = React.useRef<(() => Promise<void>) | null>(null);
  const router = useRouter();

  // Nobody's household on screen: signed out, or about to be someone else's.
  const [clears, setClears] = React.useState(0);
  const onCleared = React.useRef<(() => void)[]>([]);
  // After the empty screens are drawn, not just asked for: React would merge
  // the empty household with the next one, and a list that keeps to the
  // household's id would stay on the last person's.
  React.useEffect(() => {
    for (const done of onCleared.current.splice(0)) done();
  }, [clears]);
  const clearHousehold = React.useCallback((): Promise<void> => {
    setClears((n) => n + 1);
    setGroup(null);
    setCurrentUserId(null);
    setUserSettings(null);
    setPreliminaryScores([]);
    setMemberProfiles({});
    setGroupMembers([]);
    setIsGroupOwner(false);
    setPendingInvitations([]);
    setSentInvitations([]);
    setModuleRows(null);
    setError(null);
    return new Promise((resolve) => onCleared.current.push(resolve));
  }, [setGroup, setGroupMembers, setMemberProfiles, setPendingInvitations, setPreliminaryScores, setSentInvitations, setUserSettings]);

  const fetchAllOnce = React.useCallback(async () => {
    const server = await getStoredServer();
    if (!server) {
      // No server configured yet (first-run picker/login) — nothing to fetch,
      // and clientReady stays false so a stale snapshot group can't activate stores.
      setLoading(false);
      return;
    }

    const supabase = getSupabaseClient(server.config);
    setClientReady(true);
    // First boot after the server picker: the picker's config already says
    // which modules this server offers.
    if (snapshot?.availableModules === undefined && server.config.modules !== undefined) {
      setAvailableModules(server.config.modules ?? null);
    }
    // Same for the server's schema: the stored config answered, so a missing
    // version means a server that predates versions (core server-features.ts).
    if (snapshot?.serverSchema === undefined) setServerSchema(server.config.schemaVersion ?? null);
    // Versions (core app-release.ts) start from the stored config too, and the
    // refresh below brings the newest release.
    setServerRelease(serverReleaseFromConfig(server.config));
    // Refresh the offered modules in the background, never blocking the
    // household fetch below; a failure keeps the cached list.
    fetchPublicConfig(server.origin)
      .then((config) => {
        setAvailableModules(config.modules ?? null);
        setServerSchema(config.schemaVersion ?? null);
        setServerRelease(serverReleaseFromConfig(config));
        // The resume check (server-release-refresh.ts) need not ask again soon.
        markServerReleaseFresh();
        const cached = readDataCacheSnapshot();
        if (cached) {
          writeDataCacheSnapshot({
            ...cached,
            availableModules: config.modules ?? null,
            serverSchema: config.schemaVersion ?? null,
          });
        }
      })
      .catch(() => {});
    // Cache-first, like web's DataCacheProvider: a returning user's snapshot
    // already holds the group, so screens paint from it now and the fetch
    // below revalidates in the background. Without this every screen sat on
    // its "Loading…" state for the whole fetchGroupData() chain (several
    // network round trips, plus a token refresh) on every cold start.
    if (snapshot?.group && snapshot.currentUserId) setLoading(false);
    const result = await fetchGroupData(supabase);

    if (result.authUnavailable) {
      // Offline, or the auth server is unreachable — keep whatever the
      // snapshot/prior state already painted rather than clearing it.
      // Nothing was fetched for anyone: a later sign-in event fetches, whoever it is for.
      fetchedFor.current = null;
      setLoading(false);
      return;
    }

    fetchedFor.current = result.currentUserId;
    if (result.currentUserId === null) {
      // Unauthenticated — nothing to render for this user. useAuthGuard's
      // onAuthStateChange subscription normally catches a sign-out, but the
      // very first fetchAll() run (cold boot) can race ahead of that
      // subscription binding; redirect here too instead of painting a
      // group-less screen.
      void clearHousehold();
      setLoading(false);
      writeDataCacheSnapshot({ group: null, userSettings: null, currentUserId: null });
      // Read at the call (lib/route-now.ts): this provider wraps every screen and no longer renders on each page change.
      redirectToLogin(router, currentPath() ?? '/');
      return;
    }

    // Before anything of this person is shown or kept: their own saved copies,
    // and nothing left of whoever used this phone before (core device-person.ts).
    if (await arriveOnDevice(result.currentUserId)) {
      // Someone else's screens are still up (their session ended without a
      // sign-out here): draw once with no household, so every list is let go.
      await clearHousehold();
    }

    if (result.fetchError) {
      // A query genuinely failed (membership lookup, group auto-create, or
      // the member-profiles RPC) rather than legitimately returning zero
      // rows — keep whatever is currently painted and surface the error for
      // a Retry instead of silently collapsing to group: null, which would
      // look identical to a real "no group" state.
      setLoading(false);
      const attempt = failedFetches.current++;
      const delay = FETCH_RETRY_DELAYS_MS[attempt];
      if (retryTimer.current) clearTimeout(retryTimer.current);
      if (delay !== undefined) {
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null;
          fetchAllRef.current?.();
        }, delay);
      } else {
        console.warn('[data-cache] household fetch failed:', result.fetchError);
        setError(result.fetchError);
      }
      return;
    }

    failedFetches.current = 0;
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    setError(null);
    setCurrentUserId(result.currentUserId);
    const nextGroup = result.hasMembership ? result.group : null;
    setGroup(nextGroup);
    setUserSettings(result.userSettings);
    if (result.preliminaryScores !== null) setPreliminaryScores(result.preliminaryScores);
    setMemberProfiles(result.hasMembership ? result.memberProfiles : {});
    setGroupMembers(result.hasMembership ? result.groupMembers : []);
    setIsGroupOwner(result.hasMembership ? result.isGroupOwner : false);
    setSentInvitations(result.hasMembership ? result.sentInvitations : []);
    if (result.pendingInvitations !== null) setPendingInvitations(result.pendingInvitations);
    // null = the query failed (e.g. table not migrated yet): keep what's cached.
    if (!result.hasMembership) setModuleRows(null);
    else if (result.groupModules !== null) setModuleRows(result.groupModules);
    setLoading(false);

    writeDataCacheSnapshot({
      group: nextGroup,
      userSettings: result.userSettings,
      currentUserId: result.currentUserId,
      memberProfiles: result.hasMembership ? result.memberProfiles : {},
      groupMembers: result.hasMembership ? result.groupMembers : [],
      groupModules: getModulesSnapshot().rows,
      availableModules: getModulesSnapshot().available,
      serverSchema: getModulesSnapshot().schema,
    });
  }, [router, snapshot, clearHousehold, setGroup, setGroupMembers, setMemberProfiles, setPendingInvitations, setPreliminaryScores, setSentInvitations, setUserSettings]);
  // The fetch that is running now, if any: a sign-in event that lands during it
  // waits for it and then fetches only if it was for someone else (HOUP-965).
  const inFlight = React.useRef<Promise<void> | null>(null);
  // Whom that fetch is expected to answer for: the user a sign-in event named,
  // else the last user fetched (or the snapshot's). null when nobody is known.
  const inFlightFor = React.useRef<string | null>(null);
  const runFetch = React.useCallback(
    (forUser: string | null) => {
      const run: Promise<void> = fetchAllOnce().finally(() => {
        if (inFlight.current === run) inFlight.current = null;
      });
      inFlight.current = run;
      inFlightFor.current = forUser;
      return run;
    },
    [fetchAllOnce]
  );
  const fetchAll = React.useCallback(() => runFetch(fetchedFor.current), [runFetch]);
  React.useEffect(() => {
    fetchAllRef.current = fetchAll;
  }, [fetchAll]);
  React.useEffect(
    () => () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    []
  );

  // Back from the background with the banner up: try again, since the
  // network the failed fetch ran on is likely back.
  const errorRef = React.useRef(error);
  React.useEffect(() => {
    errorRef.current = error;
  }, [error]);
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !errorRef.current) return;
      failedFetches.current = 0;
      fetchAll();
    });
    return () => sub.remove();
  }, [fetchAll]);

  const userSettingsRef = React.useRef(userSettings);
  React.useEffect(() => {
    userSettingsRef.current = userSettings;
  }, [userSettings]);
  const updateUserSettings = React.useCallback<DataCache['updateUserSettings']>(
    async (patch) => {
      const prev = userSettingsRef.current;
      const show = (next: UserSettings) => {
        userSettingsRef.current = next;
        setUserSettings(next);
        const cached = readDataCacheSnapshot();
        if (cached) writeDataCacheSnapshot({ ...cached, userSettings: next });
      };
      if (prev) show({ ...prev, ...patch });
      const server = await getStoredServer();
      if (!server) return;
      if (await saveSetting(() => getSupabaseClient(server.config), patch)) {
        // A new user has no row to patch yet: read back the one just made.
        if (!prev) await fetchAll();
        return;
      }
      // Not saved: put back what this change replaced, and nothing a later one set.
      const now = userSettingsRef.current;
      if (!prev || !now) return;
      const keys = (Object.keys(patch) as (keyof typeof patch)[]).filter((k) => now[k] === patch[k]);
      show({ ...now, ...Object.fromEntries(keys.map((k) => [k, prev[k]])) });
    },
    [fetchAll, setUserSettings]
  );

  React.useEffect(() => {
    if (fetched.current) return;
    fetched.current = true;
    fetchAll();
  }, [fetchAll]);

  // HOUP-193: the mount-once fetch above runs before any sign-in on a fresh
  // boot (server picker/login has no session yet), so a subsequent sign-in —
  // password or Google — landed a valid session with `group`/`currentUserId`
  // still stuck at that pre-auth null result. Nothing re-ran fetchAll(), so
  // /home rendered the stale empty state until a full app reload re-primed
  // this provider from scratch. Mirrors useAuthGuard's self-priming +
  // resubscribe-on-client-change pattern so a server switch rebinds this too.
  React.useEffect(() => {
    let cancelled = false;
    let unsubscribeAuth: (() => void) | undefined;

    async function fetchUnlessFetchedFor(userId: string | undefined) {
      // The phone's Supabase client has no timeout, so a hung fetch must not
      // hold a sign-in back: another user's fetch never waits on it, and the
      // same user's waits at most SIGN_IN_FETCH_WAIT_MS before fetching anyway.
      const deadline = Date.now() + SIGN_IN_FETCH_WAIT_MS;
      let waitedOut = false;
      while (inFlight.current) {
        const running = inFlight.current;
        if (userId && inFlightFor.current && inFlightFor.current !== userId) {
          waitedOut = true;
          break;
        }
        const left = deadline - Date.now();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const ended = await Promise.race([
          // That fetch's own caller handles its failure: here it only had to end.
          running.then(
            () => true,
            () => true
          ),
          new Promise<false>((resolve) => {
            timer = setTimeout(() => resolve(false), Math.max(0, left));
          }),
        ]);
        clearTimeout(timer);
        if (!ended) {
          waitedOut = true;
          break;
        }
      }
      if (cancelled || (!waitedOut && userId === fetchedFor.current)) return;
      await runFetch(userId ?? null);
    }

    async function subscribe() {
      unsubscribeAuth?.();
      unsubscribeAuth = undefined;

      const server = await getStoredServer();
      if (cancelled || !server) return;

      const supabase = getSupabaseClient(server.config);
      const {
        data: { subscription },
      } = authGateway.onAuthStateChange(supabase, (event, session) => {
        if (event === 'SIGNED_OUT') {
          fetchedFor.current = null;
          // Screens let go of this person's lists before anyone else's arrive.
          void clearHousehold();
        }
        // Their lists stop syncing for the last person at once; the fetch below draws the screens anew.
        if (session) sessionStarted(session.user.id);
        // A sign-in as someone new (or after a sign-out) fetches; the same user's session coming back does not.
        // Session recovery on a cold start fires SIGNED_IN while the first fetch still runs: wait for that
        // fetch to say whom it was for before deciding.
        if (event === 'SIGNED_IN') void fetchUnlessFetchedFor(session?.user.id);
      });
      unsubscribeAuth = () => subscription.unsubscribe();
    }

    subscribe();
    const unsubscribeClientChange = onSupabaseClientChange(() => {
      // A new client is a new server or a fresh sign-in: its first sign-in always fetches.
      fetchedFor.current = null;
      subscribe();
    });

    return () => {
      cancelled = true;
      unsubscribeClientChange();
      unsubscribeAuth?.();
    };
  }, [clearHousehold, fetchAll, runFetch]);

  React.useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected ?? false;
      setIsOnline((prev) => {
        if (!prev && online) fetchAll();
        return online;
      });
    });
    return unsubscribe;
  }, [fetchAll]);

  // Modules: a switch flipped on another device reaches this one live, the
  // same way web's data cache refetches on a group_modules change.
  const liveGroupId = clientReady ? group?.id : null;
  useGroupTableRealtime({
    table: 'group_modules',
    groupId: liveGroupId,
    onChange: () => {
      fetchAll();
    },
  });

  // HOUP-240: this provider wraps <Stack/> (every mounted screen, current and
  // frozen). A fresh object literal here would make every useDataCache()
  // consumer in the tree (every screen, not just the active one) render again
  // whenever this provider renders, whether or not a field it reads changed.
  // Memoized so the value's identity holds. (It no longer reads the path, so a
  // page change does not render it at all: lib/route-now.ts.)
  const value = React.useMemo<DataCache>(
    () => ({
      group: clientReady ? group : null,
      currentUserId,
      userSettings,
      preliminaryScores,
      memberProfiles,
      groupMembers,
      isGroupOwner,
      pendingInvitations,
      sentInvitations,
      loading,
      isOnline,
      error,
      refresh: fetchAll,
      updateUserSettings,
    }),
    [
      clientReady,
      group,
      currentUserId,
      userSettings,
      preliminaryScores,
      memberProfiles,
      groupMembers,
      isGroupOwner,
      pendingInvitations,
      sentInvitations,
      loading,
      isOnline,
      error,
      fetchAll,
      updateUserSettings,
    ]
  );

  // Person colours follow the household's joining order (core popPersonColour).
  // Set during render, before any avatar or fin below reads it.
  React.useMemo(() => setHouseholdMembers(groupMembers), [groupMembers]);

  return <DataCacheContext.Provider value={value}>{children}</DataCacheContext.Provider>;
}
