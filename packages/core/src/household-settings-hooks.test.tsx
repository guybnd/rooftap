// @vitest-environment jsdom
// Settings > Household, Home profile and Agents, the renewal sheet and the
// star rating of a home: each one's logic, once for both apps.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast } from './app-toast';
import type { Group } from './types';

const db = vi.hoisted(() => ({
  home: vi.fn(async (..._: unknown[]) => null as unknown),
  rename: vi.fn(async () => null as unknown),
  region: vi.fn(async () => null as unknown),
  invite: vi.fn(async () => 'sent'),
  lease: vi.fn(async (..._: unknown[]) => {}),
  score: vi.fn(async (..._: unknown[]) => null as unknown),
  write: vi.fn(),
  patch: vi.fn(),
  remove: vi.fn(),
  confirm: vi.fn(async () => true),
  rows: {} as Record<string, unknown[]>,
}));
const NONE: unknown[] = [];
vi.mock('./data/group-admin', async (real) => ({ ...(await real<object>()), updateHomeProfile: db.home, renameGroup: db.rename, setGroupRegion: db.region, inviteToGroup: db.invite, fetchProfileLabels: async () => ({ u9: 'Sam' }) }));
vi.mock('./lease', async (real) => ({ ...(await real<object>()), syncLeaseReminder: db.lease }));
vi.mock('./modules/search/listing-data', async (real) => ({ ...(await real<object>()), setPreliminaryScore: db.score }));
vi.mock('./modules-store', () => ({ useModules: () => ({ isEnabled: () => true, server: () => true }) }));
vi.mock('./dialog-store', () => ({ dialog: { confirm: db.confirm } }));
vi.mock('./report', () => ({ reportError: vi.fn() }));
vi.mock('./data/stores', () => ({ agents$: () => 'agents', apartmentAgents$: () => 'links' }));
vi.mock('./data/create-group-store', () => ({ useReconnectSync: () => {}, useStoreHelpers: () => ({ writeRow: db.write, patchRow: db.patch, softDeleteRow: db.remove }) }));
vi.mock('./data/use-rows', () => ({ useRows: (s: string) => db.rows[s] ?? NONE }));
vi.mock('./data/store-environment', () => ({ envRandomUUID: () => 'new-id' }));

const { useHomeProfile } = await import('./use-home-profile');
const { useGroupManager } = await import('./use-group-manager');
const { useAgentsManager } = await import('./modules/search/use-agents-manager');
const { useRenewalSheet } = await import('./modules/insurance/use-renewal-sheet');
const { preliminaryScoreSummary, useMyPreliminaryScore } = await import('./modules/search/use-preliminary-score');

const said: string[] = [];
const getClient = () => ({}) as never;
beforeEach(() => {
  vi.clearAllMocks();
  db.rows = {};
  setAppToast({ message: vi.fn(), success: (t) => said.push(t), error: (t) => said.push(t) });
});
afterEach(() => {
  setAppToast(null);
  said.length = 0;
});

describe('useHomeProfile', () => {
  const group = { id: 'g', home_address: '1 Elm St', home_lat: 1, home_lng: 2, home_move_in_date: null, lease_end_date: '2027-06-30', lease_notice_days: 30 } as unknown as Group;
  const geocode = vi.fn(async () => ({ lat: 8, lng: 9 }));
  const open = () => renderHook(() => useHomeProfile({ group, getClient, geocode, refresh: async () => {} }));

  it('keeps the place of an address that did not change, and finds a new one', async () => {
    const { result } = open();
    act(() => result.current.set({ noticeDays: '45' }));
    await act(() => result.current.save());
    expect(geocode).not.toHaveBeenCalled();
    expect(db.home).toHaveBeenLastCalledWith({}, 'g', expect.objectContaining({ home_lat: 1, home_lng: 2, lease_notice_days: 45 }));
    expect(db.lease).toHaveBeenLastCalledWith({}, expect.objectContaining({ was: { leaseEndDate: '2027-06-30', noticeDays: 30 } }));
    act(() => result.current.set({ address: ' 2 Oak St ' }));
    await act(() => result.current.save());
    expect(db.home).toHaveBeenLastCalledWith({}, 'g', expect.objectContaining({ home_address: '2 Oak St', home_lat: 8, home_lng: 9 }));
    expect(said).toEqual(['Home profile saved', 'Home profile saved']);
  });

  it('an address that was cleared has no place on the map', async () => {
    const { result } = open();
    act(() => result.current.set({ address: '' }));
    await act(() => result.current.save());
    expect(geocode).not.toHaveBeenCalled();
    expect(db.home).toHaveBeenLastCalledWith({}, 'g', expect.objectContaining({ home_address: null, home_lat: null, home_lng: null }));
  });

  it('says what went wrong, and leaves Save there to try again', async () => {
    const { result } = open();
    act(() => result.current.set({ noticeDays: 'soon' }));
    await act(() => result.current.save());
    expect(db.home).not.toHaveBeenCalled();
    act(() => result.current.set({ noticeDays: '30' }));
    db.lease.mockRejectedValueOnce(new Error('no'));
    await act(() => result.current.save());
    expect(result.current.changed).toBe(true);
    db.home.mockResolvedValueOnce({ message: 'refused' });
    await act(() => result.current.save());
    expect(result.current.saving).toBe(false);
    expect(said).toEqual(['Notice period must be a whole number of days, up to 730', "Saved, but the lease reminder didn't update. Save again to retry", "Couldn't save. Try again"]);
  });

  it('keeps Save after the reminder failed, also once the saved lease came back, and still compares with the old lease', async () => {
    let home = group;
    const { result, rerender } = renderHook(() =>
      useHomeProfile({ group: home, getClient, geocode, refresh: () => { home = { ...home, lease_end_date: '2028-06-30' }; } }),
    );
    act(() => result.current.set({ leaseEndDate: '2028-06-30' }));
    db.lease.mockRejectedValueOnce(new Error('no'));
    await act(() => result.current.save());
    rerender();
    expect(result.current.changed).toBe(true);
    await act(() => result.current.save());
    expect(db.lease).toHaveBeenLastCalledWith({}, expect.objectContaining({ was: { leaseEndDate: '2027-06-30', noticeDays: 30 } }));
    expect(result.current.changed).toBe(false);
  });
});

describe('useGroupManager', () => {
  const group = { id: 'g', name: 'Home', region: 'AU', currency: null } as unknown as Group;
  const members = [{ user_id: 'me', role: 'owner' }, { user_id: 'u2', role: 'member' }] as never;
  const profiles = { me: { name: 'Ana', email: 'ana@x.y', avatar: null }, u2: { name: null, email: 'bo@x.y', avatar: null } };
  const none = [] as never;
  const open = (sent = none) =>
    renderHook(() => useGroupManager({ group, groupMembers: members, memberProfiles: profiles, isGroupOwner: true, currentUserId: 'me', sentInvitations: sent, isOnline: true, getClient, refresh: async () => {} }));

  it('names the members, and only others can be removed', () => {
    const { result } = open();
    expect(result.current.people.map((p) => [p.name, p.isYou, !!p.remove])).toEqual([
      ['Ana', true, false],
      ['bo@x.y', false, true],
    ]);
    expect(result.current.memberCount).toBe('2 members');
  });

  it('renames only to a new name', async () => {
    const { result } = open();
    act(() => result.current.editName());
    await act(() => result.current.rename());
    expect(db.rename).not.toHaveBeenCalled();
    act(() => result.current.editName());
    act(() => result.current.setName(' Beach house '));
    await act(() => result.current.rename());
    expect(db.rename).toHaveBeenCalledWith({}, 'g', 'Beach house');
    expect(result.current.editingName).toBe(false);
  });

  it('keeps the email when an invite is refused, and shows who is invited', async () => {
    const sent = [{ id: 'i1', invited_user_id: 'u9' }, { id: 'i2', invited_user_id: 'abcdefghij' }] as never;
    const { result } = open(sent);
    await act(async () => {});
    expect(result.current.invited).toEqual([{ id: 'i1', name: 'Sam' }, { id: 'i2', name: 'abcdefgh…' }]);
    act(() => result.current.invite.setEmail(' Cy@X.y '));
    db.invite.mockResolvedValueOnce('already_member');
    await act(() => result.current.invite.send());
    expect(result.current.invite).toMatchObject({ email: ' Cy@X.y ', error: 'User is already a member', sending: false });
    await act(() => result.current.invite.send());
    expect(result.current.invite).toMatchObject({ email: '', error: null });
    expect(said).toEqual(['Invitation sent to cy@x.y']);
  });

  it("shows the database's words when a region is refused", async () => {
    const { result } = open();
    db.region.mockResolvedValueOnce({ message: 'bad region' });
    await act(() => result.current.region.change('NZ'));
    expect(said).toEqual(['Failed to update region: bad region']);
    expect(result.current.region.disabled).toBe(false);
  });
});

describe('useAgentsManager', () => {
  const agent = { id: 'a', name: 'Kim', phone: '0400', notes: 'nice', color: '#111' };

  it('adds, edits, and starts clean each time', () => {
    db.rows.agents = [agent];
    const { result } = renderHook(() => useAgentsManager('g', 'me'));
    act(() => result.current.rows[0].edit());
    expect(result.current.rows[0].editing).toBe(true);
    act(() => result.current.set({ phone: ' ' }));
    act(() => result.current.save());
    expect(db.patch).toHaveBeenCalledWith('a', { name: 'Kim', phone: null, notes: 'nice' });
    act(() => result.current.add());
    expect(result.current.fields).toEqual({ name: '', phone: '', notes: '' });
    act(() => result.current.save());
    expect(db.write).not.toHaveBeenCalled();
    act(() => result.current.set({ name: ' Lee ' }));
    act(() => result.current.save());
    expect(db.write).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-id', group_id: 'g', name: 'Lee', phone: null, notes: null }));
    expect(result.current.adding).toBe(false);
  });

  it('keeps an agent who is on a listing', async () => {
    db.rows = { agents: [agent], links: [{ agent_id: 'a' }] };
    const { result, rerender } = renderHook(() => useAgentsManager('g', 'me'));
    expect(result.current.rows[0].meta).toBe('0400 · 1 listing');
    await act(() => result.current.rows[0].remove());
    expect(result.current.error).toBe('Kim is on 1 listing. Unassign them first.');
    db.rows = { agents: [agent] };
    rerender();
    await act(() => result.current.rows[0].remove());
    expect(db.remove).toHaveBeenCalledWith('a');
  });
});

describe('two agents at once', () => {
  it('keeps what was typed for a new agent while another one is edited', () => {
    db.rows = { agents: [{ id: 'a', name: 'Ann', phone: null, notes: null }], links: [] };
    const { result } = renderHook(() => useAgentsManager('g', 'me'));
    act(() => result.current.add());
    act(() => result.current.set({ name: 'Half ty' }));
    act(() => result.current.rows[0].edit());
    expect(result.current.fields.name).toBe('Ann');
    act(() => result.current.cancel());
    act(() => result.current.add());
    expect(result.current.fields.name).toBe('Half ty');
    act(() => result.current.cancel());
    act(() => result.current.add());
    expect(result.current.fields.name).toBe('');
  });

  it('opens an agent as it is now, also after another one was opened in between', () => {
    db.rows = { agents: [{ id: 'a', name: 'Ann', phone: '1', notes: null }, { id: 'b', name: 'Bob', phone: null, notes: null }], links: [] };
    const { result, rerender } = renderHook(() => useAgentsManager('g', 'me'));
    act(() => result.current.rows[0].edit());
    act(() => result.current.rows[1].edit());
    db.rows = { agents: [{ id: 'a', name: 'Ann', phone: '999', notes: 'new' }, { id: 'b', name: 'Bob', phone: null, notes: null }], links: [] };
    rerender();
    act(() => result.current.rows[0].edit());
    expect(result.current.fields).toEqual({ name: 'Ann', phone: '999', notes: 'new' });
  });
});

describe('useRenewalSheet', () => {
  it('logs the price and the quotes, and refuses half a quote', () => {
    const policy = { id: 'p', kind: 'car', premium_cents: 50000, renewal_premium_cents: 60000, claims_phone: '13 11 11', quotes: [] } as never;
    const api = { home: 'AUD', patch: vi.fn(), logQuote: vi.fn(), renew: vi.fn() };
    const onOpenChange = vi.fn();
    const { result } = renderHook(() => useRenewalSheet({ policy, api: api as never, region: 'AU', onOpenChange }));
    expect(result.current).toMatchObject({ rising: true, claimsHref: 'tel:131111', canSavePrice: false, canAddQuote: false });
    act(() => result.current.setQuoteFrom('Acme '));
    act(() => result.current.addQuote());
    expect(api.logQuote).not.toHaveBeenCalled();
    act(() => result.current.setQuotePrice('450'));
    act(() => result.current.addQuote());
    expect(api.logQuote).toHaveBeenCalledWith(policy, expect.objectContaining({ provider: 'Acme', cents: 45000 }));
    expect(result.current.quoteFrom).toBe('');
    act(() => result.current.renew());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('the star rating of a home', () => {
  const scores = [{ id: 's1', user_id: 'me', score: 6 }, { id: 's2', user_id: 'u2', score: 9 }] as never;

  it('sums up what everyone gave', () => {
    expect(preliminaryScoreSummary(scores, 'me', { u2: { name: null, email: 'bo@x.y', avatar: null } })).toEqual({ average: 7.5, others: [{ id: 's2', name: 'bo', avatar: null, score: 9 }] });
    expect(preliminaryScoreSummary([], 'me', {}).average).toBeNull();
  });

  it('shows the new rating while it saves, and says so when it is refused', async () => {
    let answer: (error: unknown) => void = () => {};
    db.score.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const refresh = vi.fn();
    const { result } = renderHook(() => useMyPreliminaryScore({ apartmentId: 'h', scores, currentUserId: 'me', getClient, refresh }));
    let done: Promise<void> | undefined;
    act(() => void (done = result.current.rate(8)));
    expect(result.current).toMatchObject({ value: 8, saving: true });
    await act(async () => {
      answer({ message: 'refused' });
      await done;
    });
    expect(result.current).toMatchObject({ value: 6, saving: false });
    expect(refresh).not.toHaveBeenCalled();
    expect(said).toEqual(["Couldn't save your rating. Try again"]);
  });
});
