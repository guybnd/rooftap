'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { dialog } from '../dialog-store';
import { suggestedHomeName } from '../first-run';
import { useModules } from '../modules-store';
import type { GroupMember } from '../types';
import type { MemberProfiles } from '../household-people';
import { leaveHousehold, makeHouseholdOwner, removeGroupMember } from './group-admin';

export interface HouseholdPerson {
  id: string;
  name: string;
  /** "Member", with their email address when the name isn't it already. */
  meta: string;
  initial: string;
  avatar: string | null;
  isYou: boolean;
  /** Asks first, then makes them the owner. Null when you can't. */
  makeOwner: (() => Promise<void>) | null;
  /** Asks first, then removes them. Null when you can't. */
  remove: (() => Promise<void>) | null;
}

export interface LeaveRow {
  label: string;
  meta: string;
  /** Asks first, then leaves. Null while an owner has to hand the home over. */
  leave: (() => Promise<void>) | null;
}

/** The people in Settings > Household, for both apps: who is there, handing the home over, and leaving it. */
export function useHouseholdPeople({
  client,
  group,
  members,
  profiles,
  currentUserId,
  isOwner,
  online,
  refresh,
  say,
}: {
  client: () => SupabaseClient;
  group: { id: string; name: string } | null;
  members: readonly GroupMember[];
  profiles: MemberProfiles;
  currentUserId: string | null;
  isOwner: boolean;
  online: boolean;
  /** Reloads the household after a change. */
  refresh: () => unknown;
  say: { success: (message: string) => void; error: (message: string) => void };
}): { people: HouseholdPerson[]; leaveRow: LeaveRow | null } {
  const canChange = useModules().server('household.leave');
  if (!group) return { people: [], leaveRow: null };

  const run = async (ask: Parameters<typeof dialog.confirm>[0], write: () => Promise<{ message: string } | null>, done: string, failed: string) => {
    if (!(await dialog.confirm(ask))) return;
    const error = await write();
    if (error) {
      say.error(failed);
      return;
    }
    await refresh();
    say.success(done);
  };

  const people = members.map((member): HouseholdPerson => {
    const id = member.user_id;
    const profile = profiles[id];
    const name = profile?.name || profile?.email || 'Someone';
    const role = member.role === 'owner' ? 'Owner' : 'Member';
    const others = isOwner && member.role !== 'owner';
    return {
      id,
      name,
      meta: profile?.name && profile.email ? `${role} · ${profile.email}` : role,
      initial: name[0].toUpperCase(),
      avatar: profile?.avatar ?? null,
      isYou: id === currentUserId,
      makeOwner:
        others && canChange && online
          ? () =>
              run(
                {
                  title: `Make ${name} the owner?`,
                  message: `${name} can then invite and remove people and change the home's settings. You become a member, and only ${name} can change that back.`,
                  confirmLabel: 'Make owner',
                },
                () => makeHouseholdOwner(client(), id),
                `${name} is the owner now`,
                "Couldn't hand the home over. Try again",
              )
          : null,
      remove:
        others && online
          ? () =>
              run(
                { title: `Remove ${name} from ${group.name}?`, message: 'What they shared stays here.', confirmLabel: 'Remove', destructive: true },
                () => removeGroupMember(client(), group.id, id),
                'Member removed',
                'Failed to remove member',
              )
          : null,
    };
  });

  const alone = members.length < 2;
  const me = currentUserId ? profiles[currentUserId] : undefined;
  const leaveRow: LeaveRow | null =
    alone || !canChange
      ? null
      : {
          label: 'Leave this home',
          meta: isOwner ? 'Make someone else the owner first' : 'Your Just me items come with you',
          leave:
            isOwner || !online
              ? null
              : () =>
                  run(
                    {
                      title: `Leave ${group.name}?`,
                      message: 'You get a home of your own, and your Just me items come with you. Everything you share here stays. To come back, you need a new invitation.',
                      confirmLabel: 'Leave',
                      destructive: true,
                    },
                    () => leaveHousehold(client(), suggestedHomeName(me?.name)),
                    `You left ${group.name}`,
                    "Couldn't leave this home. Try again",
                  ),
        };

  return { people, leaveRow };
}
