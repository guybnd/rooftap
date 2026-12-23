'use client';

// Settings > Household, for both apps: its name, members, region, currency
// and invitations.

import { useEffect, useMemo, useState } from 'react';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { appToast } from './app-toast';
import { currencyPickerOptions, FOLLOW_REGION_CURRENCY } from './currency';
import {
  cancelGroupInvitation,
  declineGroupInvitation,
  fetchProfileLabels,
  GROUP_INVITE_ERRORS,
  inviteToGroup,
  renameGroup,
  setGroupCurrency,
  setGroupRegion,
} from './data/group-admin';
import { useHouseholdPeople } from './data/use-household-people';
import type { MemberProfiles } from './household-people';
import { currencyForCountry, DEFAULT_REGION, hasCuratedContent, regionsToOptions } from './region';
import type { Group, GroupInvitation, GroupMember } from './types';

export function useGroupManager({
  group,
  groupMembers,
  memberProfiles,
  isGroupOwner,
  currentUserId,
  sentInvitations,
  isOnline,
  getClient,
  refresh,
}: {
  group: Group | null | undefined;
  groupMembers: readonly GroupMember[];
  memberProfiles: MemberProfiles;
  isGroupOwner: boolean;
  currentUserId: string | null;
  sentInvitations: readonly GroupInvitation[];
  isOnline: boolean;
  getClient: () => SupabaseClient;
  refresh: () => unknown;
}) {
  const { people, leaveRow } = useHouseholdPeople({
    client: getClient,
    group: group ?? null,
    members: groupMembers,
    profiles: memberProfiles,
    currentUserId,
    isOwner: isGroupOwner,
    online: isOnline,
    refresh,
    say: appToast,
  });
  /** The name as typed; null while it is not being changed. */
  const [draftName, setDraftName] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  /** What is being saved. Each has its own, so a new region can't free the Invite button. */
  const [busy, setBusy] = useState({ invite: false, region: false, currency: false });
  const during = async (what: keyof typeof busy, work: () => Promise<void>) => {
    setBusy((b) => ({ ...b, [what]: true }));
    try {
      await work();
    } finally {
      setBusy((b) => ({ ...b, [what]: false }));
    }
  };
  const [accepting, setAccepting] = useState<GroupInvitation | null>(null);
  const [invitedNames, setInvitedNames] = useState<Record<string, string>>({});

  // Built once: Intl.DisplayNames is not cheap.
  const regionOptions = useMemo(() => regionsToOptions(), []);
  const region = group?.region || DEFAULT_REGION;
  const regionCurrency = currencyForCountry(region);
  const currencyOptions = useMemo(() => currencyPickerOptions(regionCurrency), [regionCurrency]);

  useEffect(() => {
    if (sentInvitations.length === 0) return;
    let gone = false;
    void fetchProfileLabels(getClient(), sentInvitations.map((i) => i.invited_user_id)).then((labels) => {
      if (labels && !gone) setInvitedNames(labels);
    });
    return () => {
      gone = true;
    };
  }, [sentInvitations, getClient]);

  /** Runs one write, then says how it went. */
  const write = async (work: Promise<PostgrestError | null>, done: string, failed: string | ((error: PostgrestError) => string)) => {
    const error = await work;
    if (error) {
      appToast.error(typeof failed === 'string' ? failed : failed(error));
      return;
    }
    await refresh();
    appToast.success(done);
  };

  return {
    // The name
    editingName: draftName !== null,
    name: draftName ?? '',
    setName: setDraftName as (name: string) => void,
    editName: () => setDraftName(group?.name ?? ''),
    cancelName: () => setDraftName(null),
    rename: async () => {
      const next = draftName?.trim();
      if (group && next && next !== group.name) await write(renameGroup(getClient(), group.id, next), 'Group renamed', 'Failed to rename group');
      setDraftName(null);
    },

    // Region and currency
    region: {
      value: region,
      /** The region as a person reads it. */
      label: regionOptions.find((o) => o.value === region)?.primary ?? region,
      options: regionOptions,
      /** There is local content for it. */
      curated: hasCuratedContent(region),
      disabled: busy.region || !isOnline,
      change: async (next: string) => {
        if (!group || next === region) return;
        // The database only takes regions it knows, so its own words say what is wrong.
        await during('region', () => write(setGroupRegion(getClient(), group.id, next), 'Region updated', (e) => `Failed to update region: ${e.message}`));
      },
    },
    currency: {
      value: group?.currency ?? FOLLOW_REGION_CURRENCY,
      options: currencyOptions,
      disabled: busy.currency || !isOnline,
      change: async (next: string) => {
        const currency = next === FOLLOW_REGION_CURRENCY ? null : next;
        if (!group || currency === (group.currency ?? null)) return;
        await during('currency', () => write(setGroupCurrency(getClient(), group.id, currency), 'Currency updated', (e) => `Failed to update currency: ${e.message}`));
      },
    },

    // Members
    people,
    leaveRow,
    memberCount: `${groupMembers.length} member${groupMembers.length !== 1 ? 's' : ''}`,

    // Invitations
    invite: {
      email: inviteEmail,
      setEmail: (email: string) => {
        setInviteEmail(email);
        setInviteError(null);
      },
      error: inviteError,
      sending: busy.invite,
      disabled: busy.invite || !inviteEmail.trim() || !isOnline,
      send: async () => {
        const email = inviteEmail.trim().toLowerCase();
        if (!group || !isOnline || !email) return;
        setInviteError(null);
        await during('invite', async () => {
          const result = await inviteToGroup(getClient(), {
            groupId: group.id,
            invitedBy: currentUserId,
            email,
            memberIds: groupMembers.map((m) => m.user_id),
            invitedIds: sentInvitations.map((i) => i.invited_user_id),
          });
          if (result === 'sent') {
            setInviteEmail('');
            await refresh();
            appToast.success(`Invitation sent to ${email}`);
          } else {
            setInviteError(GROUP_INVITE_ERRORS[result]);
          }
        });
      },
    },
    invited: sentInvitations.map((i) => ({ id: i.id, name: invitedNames[i.invited_user_id] ?? `${i.invited_user_id.slice(0, 8)}…` })),
    cancelInvite: (id: string) => write(cancelGroupInvitation(getClient(), id), 'Invitation cancelled', 'Failed to cancel invitation'),
    decline: (id: string) => write(declineGroupInvitation(getClient(), id), 'Invitation declined', 'Failed to decline invitation'),
    accepting,
    accept: setAccepting as (invitation: GroupInvitation) => void,
    closeAccept: () => setAccepting(null),
  };
}
