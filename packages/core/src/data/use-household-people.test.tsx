// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDialogs, resolveDialog } from '../dialog-store';
import type { GroupMember } from '../types';
import { useHouseholdPeople } from './use-household-people';

let server = true;
vi.mock('../modules-store', () => ({ useModules: () => ({ server: () => server }) }));

const rpc = vi.fn(async (): Promise<{ error: { message: string } | null }> => ({ error: null }));
const refresh = vi.fn();
const say = { success: vi.fn(), error: vi.fn() };
const member = (user_id: string, role: string) => ({ group_id: 'g', user_id, role }) as GroupMember;
const show = (you: string, members = [member('guy', 'owner'), member('noa', 'member')], online = true) =>
  renderHook(() =>
    useHouseholdPeople({
      client: () => ({ rpc }) as unknown as SupabaseClient,
      group: { id: 'g', name: 'Our home' },
      members,
      profiles: { guy: { name: 'Guy', email: 'guy@example.com', avatar: null }, noa: { name: 'Noa', email: '', avatar: null } },
      currentUserId: you,
      isOwner: members.find((m) => m.user_id === you)?.role === 'owner',
      online,
      refresh,
      say,
    }),
  ).result.current;
/** Presses a button that asks, and answers it. */
async function press(action: (() => Promise<void>) | null | undefined, yes: boolean) {
  await act(async () => {
    const done = action!();
    resolveDialog(getDialogs()[0].id, yes ? 1 : null);
    await done;
  });
}

beforeEach(() => {
  server = true;
  vi.clearAllMocks();
});

describe('useHouseholdPeople', () => {
  it("reads as the picked mock's rows", () => {
    const owner = show('guy');
    expect(owner.people.map((p) => [p.name, p.meta, !!p.makeOwner])).toEqual([
      ['Guy', 'Owner · guy@example.com', false],
      ['Noa', 'Member', true],
    ]);
    expect(show('noa').leaveRow).toMatchObject({ label: 'Leave this home', meta: 'Your Just me items come with you' });
  });

  it('hands the home over only after a yes', async () => {
    const [, noa] = show('guy').people;
    await press(noa.makeOwner, false);
    expect(rpc).not.toHaveBeenCalled();
    await press(noa.makeOwner, true);
    expect(rpc).toHaveBeenCalledWith('make_household_owner', { p_user: 'noa' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(say.success).toHaveBeenCalledWith('Noa is the owner now');
  });

  it('leaves for a home named after the person, and says when it failed', async () => {
    await press(show('noa').leaveRow?.leave, true);
    expect(rpc).toHaveBeenCalledWith('leave_household', { p_name: "Noa's home" });
    rpc.mockResolvedValueOnce({ error: { message: 'owner_must_hand_over' } });
    await press(show('noa').leaveRow?.leave, true);
    expect(say.error).toHaveBeenCalledWith("Couldn't leave this home. Try again");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('an owner hands over first, and someone alone has nowhere to leave', () => {
    expect(show('guy').leaveRow).toEqual({ label: 'Leave this home', meta: 'Make someone else the owner first', leave: null });
    expect(show('guy', [member('guy', 'owner')]).leaveRow).toBeNull();
  });

  it('a member changes nobody, and an older server or no connection offers neither', () => {
    expect(show('noa').people.every((p) => !p.makeOwner && !p.remove)).toBe(true);
    const offline = show('noa', undefined, false);
    expect(offline.leaveRow?.leave).toBeNull();
    server = false;
    expect([show('noa').leaveRow, show('guy').people[1].makeOwner]).toEqual([null, null]);
    expect(show('guy').people[1].remove).not.toBeNull();
  });
});
