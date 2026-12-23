// Household (group) management writes, shared by web's
// components/group-manager.tsx and mobile's settings/panels/group-manager.tsx,
// which used to run these queries inline. Reads live in group-data.ts.
// Each call returns the Supabase error (or null) so callers keep their own
// toast/alert wording.

import { PostgrestError, type SupabaseClient } from '@supabase/supabase-js';

/** What to say when the server let the write through but changed nothing: only the owner may change the household. */
export const OWNER_ONLY_ERROR = "Only the household's owner can change this";

/**
 * Runs a write that must change a row. Row-level security refuses an update or
 * a delete by leaving the row out, with no error, so a member who saved the
 * home profile read "saved" while nothing was.
 */
async function mustWrite(
  write: { select: (column: string) => PromiseLike<{ data: unknown[] | null; error: PostgrestError | null }> },
  column = 'id',
): Promise<PostgrestError | null> {
  const { data, error } = await write.select(column);
  if (error || data?.length) return error;
  return new PostgrestError({ message: OWNER_ONLY_ERROR, details: '', hint: '', code: '42501' });
}

/** Display labels (name, else email, else short id) for the given user ids. */
export async function fetchProfileLabels(
  supabase: SupabaseClient,
  userIds: string[],
): Promise<Record<string, string> | null> {
  const { data } = await supabase.rpc('get_member_profiles', { member_ids: userIds });
  if (!data) return null;
  const labels: Record<string, string> = {};
  for (const p of data as { id: string; email: string; display_name: string }[]) {
    labels[p.id] = p.display_name || p.email || p.id.slice(0, 8);
  }
  return labels;
}

export async function renameGroup(supabase: SupabaseClient, groupId: string, name: string): Promise<PostgrestError | null> {
  return mustWrite(supabase.from('groups').update({ name }).eq('id', groupId));
}

export async function setGroupRegion(supabase: SupabaseClient, groupId: string, region: string): Promise<PostgrestError | null> {
  return mustWrite(supabase.from('groups').update({ region }).eq('id', groupId));
}

/** null = follow the region's currency. */
export async function setGroupCurrency(supabase: SupabaseClient, groupId: string, currency: string | null): Promise<PostgrestError | null> {
  return mustWrite(supabase.from('groups').update({ currency }).eq('id', groupId));
}

export type GroupInviteResult = 'sent' | 'not_found' | 'already_member' | 'already_invited' | 'failed';

/** User-facing message for every invite outcome except 'sent'. */
export const GROUP_INVITE_ERRORS: Record<Exclude<GroupInviteResult, 'sent'>, string> = {
  not_found: 'User not found. They must sign up first.',
  already_member: 'User is already a member',
  already_invited: 'Invitation already sent to this user',
  failed: 'Failed to send invitation',
};

/**
 * Invite an existing user (looked up by email) to the group. Members and
 * users with a pending invitation are refused before anything is written.
 */
export async function inviteToGroup(
  supabase: SupabaseClient,
  opts: {
    groupId: string;
    invitedBy: string | null;
    email: string;
    memberIds: string[];
    invitedIds: string[];
  },
): Promise<GroupInviteResult> {
  const { data: userId, error: lookupErr } = await supabase.rpc('lookup_user_id_by_email', { p_email: opts.email });
  if (lookupErr || !userId) return 'not_found';
  if (opts.memberIds.includes(userId)) return 'already_member';
  if (opts.invitedIds.includes(userId)) return 'already_invited';
  const { error } = await supabase
    .from('group_invitations')
    .insert({ group_id: opts.groupId, invited_by: opts.invitedBy, invited_user_id: userId });
  return error ? 'failed' : 'sent';
}

export async function cancelGroupInvitation(supabase: SupabaseClient, invitationId: string): Promise<PostgrestError | null> {
  return mustWrite(supabase.from('group_invitations').delete().eq('id', invitationId));
}

export async function declineGroupInvitation(supabase: SupabaseClient, invitationId: string): Promise<PostgrestError | null> {
  const { error } = await supabase.rpc('decline_invitation', { invitation_id: invitationId });
  return error;
}

export async function removeGroupMember(
  supabase: SupabaseClient,
  groupId: string,
  userId: string,
): Promise<PostgrestError | null> {
  return mustWrite(supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId), 'user_id');
}

/** Leaves a home others stay in, for a new one of the person's own. Their "Just me" things come along. */
export async function leaveHousehold(supabase: SupabaseClient, newHomeName: string): Promise<PostgrestError | null> {
  const { error } = await supabase.rpc('leave_household', { p_name: newHomeName });
  return error;
}

/** Makes another member the owner. The person who asks becomes a member. */
export async function makeHouseholdOwner(supabase: SupabaseClient, userId: string): Promise<PostgrestError | null> {
  const { error } = await supabase.rpc('make_household_owner', { p_user: userId });
  return error;
}

/**
 * The household's address from the welcome flow's Where step. `region` (the
 * address's country) is written only when given, so a found place can set
 * the household's region, and with it the currency that follows the region.
 */
export async function setHomePlace(
  supabase: SupabaseClient,
  groupId: string,
  place: { address: string; lat: number | null; lng: number | null; region?: string | null },
): Promise<PostgrestError | null> {
  const update: Record<string, unknown> = { home_address: place.address, home_lat: place.lat, home_lng: place.lng };
  if (place.region && /^[A-Z]{2}$/.test(place.region)) update.region = place.region;
  return mustWrite(supabase.from('groups').update(update).eq('id', groupId));
}

/** The fields of the household's home profile a screen can change (HOUP-908). */
export interface HomeProfileUpdate {
  home_address?: string | null;
  home_lat?: number | null;
  home_lng?: number | null;
  home_move_in_date?: string | null;
  lease_end_date?: string | null;
  lease_notice_days?: number | null;
  chosen_apartment_id?: string | null;
}

/** Saves part of the household's home profile. Returns the error, or null. */
export async function updateHomeProfile(
  supabase: SupabaseClient,
  groupId: string,
  update: HomeProfileUpdate,
): Promise<PostgrestError | null> {
  return mustWrite(supabase.from('groups').update(update).eq('id', groupId));
}
