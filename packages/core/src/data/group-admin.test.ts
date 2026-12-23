import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cancelGroupInvitation,
  fetchProfileLabels,
  inviteToGroup,
  removeGroupMember,
  renameGroup,
  setGroupCurrency,
  setGroupRegion,
  setHomePlace,
  updateHomeProfile,
} from './group-admin';

function fakeSupabase(rpcData: unknown, insertError: unknown = null) {
  const insert = vi.fn(() => Promise.resolve({ error: insertError }));
  const client = {
    rpc: vi.fn(() => Promise.resolve({ data: rpcData, error: null })),
    from: vi.fn(() => ({ insert })),
  };
  return { client: client as unknown as SupabaseClient, insert };
}

const base = { groupId: 'g1', invitedBy: 'me', email: 'a@b.c', memberIds: ['m1'], invitedIds: ['i1'] };

describe('inviteToGroup', () => {
  it('reports an unknown email without writing', async () => {
    const { client, insert } = fakeSupabase(null);
    expect(await inviteToGroup(client, base)).toBe('not_found');
    expect(insert).not.toHaveBeenCalled();
  });

  it('refuses existing members and already-invited users', async () => {
    expect(await inviteToGroup(fakeSupabase('m1').client, base)).toBe('already_member');
    expect(await inviteToGroup(fakeSupabase('i1').client, base)).toBe('already_invited');
  });

  it('records the invitation for a new user', async () => {
    const { client, insert } = fakeSupabase('u9');
    expect(await inviteToGroup(client, base)).toBe('sent');
    expect(insert).toHaveBeenCalledWith({ group_id: 'g1', invited_by: 'me', invited_user_id: 'u9' });
  });

  it('reports a failed insert', async () => {
    expect(await inviteToGroup(fakeSupabase('u9', { message: 'rls' }).client, base)).toBe('failed');
  });
});

describe('fetchProfileLabels', () => {
  it('prefers display name, then email, then a short id', async () => {
    const { client } = fakeSupabase([
      { id: 'u1', display_name: 'Guy', email: 'g@x' },
      { id: 'u2', display_name: '', email: 'e@x' },
      { id: 'abcdefghij', display_name: '', email: '' },
    ]);
    expect(await fetchProfileLabels(client, ['u1', 'u2', 'abcdefghij'])).toEqual({
      u1: 'Guy',
      u2: 'e@x',
      abcdefghij: 'abcdefgh',
    });
  });
});

// The database refuses a member's update by matching no row, without an error,
// and "Home profile saved" showed while nothing was.
describe('a write the server let through but that changed no row', () => {
  const answering = (rows: unknown[]) => {
    const q = { eq: () => q, select: () => Promise.resolve({ data: rows, error: null }), then: (r: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(r) };
    return { from: () => ({ update: () => q, delete: () => q }) } as unknown as SupabaseClient;
  };
  it.each<[string, (s: SupabaseClient) => Promise<{ message: string } | null>]>([
    ['renameGroup', (s) => renameGroup(s, 'g1', 'Home')],
    ['setGroupRegion', (s) => setGroupRegion(s, 'g1', 'AU')],
    ['setGroupCurrency', (s) => setGroupCurrency(s, 'g1', 'EUR')],
    ['setHomePlace', (s) => setHomePlace(s, 'g1', { address: 'x', lat: null, lng: null })],
    ['updateHomeProfile', (s) => updateHomeProfile(s, 'g1', { lease_end_date: '2028-06-30' })],
    ['removeGroupMember', (s) => removeGroupMember(s, 'g1', 'u1')],
    ['cancelGroupInvitation', (s) => cancelGroupInvitation(s, 'i1')],
  ])('%s says it failed', async (_name, write) => {
    expect(await write(answering([]))).toMatchObject({ message: "Only the household's owner can change this" });
    expect(await write(answering([{ id: 'x' }]))).toBeNull();
  });
});
