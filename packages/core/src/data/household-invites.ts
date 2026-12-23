// Household invite links (independent review n1). An owner shares one link
// (and its QR code) per household; whoever opens it can join, also a person
// with no account yet. The database side is in
// supabase/migrations/20261110050000_invite_links_and_account_deletion.sql:
// the token is only reachable through these RPCs. Web and phone share these
// helpers; the invitee's page is the web app's /join/<token>.

import type { SupabaseClient } from '@supabase/supabase-js';

/** Where an invite link opens, on the server the household lives on. */
export function inviteUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/join/${token}`;
}

/** The token in a pasted invite link (or a bare token), or null. */
export function inviteTokenFrom(input: string): string | null {
  const trimmed = input.trim();
  const match = /(?:^|\/join\/)([0-9a-f]{32})(?:[/?#]|$)/i.exec(trimmed);
  return match ? match[1].toLowerCase() : null;
}

export interface InviteLink {
  token: string;
  expiresAt: string;
}

/** The household's live link, made when there is none (or `renew` asks for a new one). Owners only. */
export async function fetchInviteLink(
  supabase: SupabaseClient,
  groupId: string,
  renew = false,
): Promise<InviteLink | null> {
  const { data, error } = await supabase.rpc('household_invite_link', { p_group_id: groupId, p_renew: renew });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row?.token) return null;
  return { token: row.token as string, expiresAt: row.expires_at as string };
}

/** Turns the household's link off, so it no longer works. */
export async function stopInviteLink(supabase: SupabaseClient, groupId: string): Promise<boolean> {
  const { error } = await supabase.rpc('stop_household_invite_link', { p_group_id: groupId });
  return !error;
}

/**
 * What joining does for a signed-in person: they are already in it, have
 * nothing to lose, leave a household they share, or have things in their own
 * household (they then accept an invitation in Settings).
 */
export type InviteFit = 'member' | 'fresh' | 'leave' | 'has_things';

export interface InvitePreview {
  household: string;
  invitedBy: string;
  members: number;
  expired: boolean;
  /** null when nobody is signed in. */
  fit: InviteFit | null;
  currentHousehold: string | null;
}

/** What a link opens; null for a link that doesn't exist (or was replaced). Works signed out. */
export async function peekInvite(supabase: SupabaseClient, token: string): Promise<InvitePreview | null | 'failed'> {
  const { data, error } = await supabase.rpc('peek_household_invite', { p_token: token });
  if (error) return 'failed';
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    household: row.household ?? 'A household',
    invitedBy: row.invited_by ?? '',
    members: row.members ?? 0,
    expired: !!row.expired,
    fit: (row.fit as InviteFit | null) ?? null,
    currentHousehold: row.current_household ?? null,
  };
}

export type JoinResult = 'joined' | 'already_member' | 'invited' | 'expired' | 'not_found' | 'failed';

export async function joinByInvite(supabase: SupabaseClient, token: string): Promise<JoinResult> {
  const { data, error } = await supabase.rpc('join_household_by_invite', { p_token: token });
  if (error) {
    if (error.message.includes('invite_expired')) return 'expired';
    if (error.message.includes('invite_not_found')) return 'not_found';
    return 'failed';
  }
  return data === 'joined' || data === 'already_member' || data === 'invited' ? data : 'failed';
}

/** The home a person leaves when they accept an invitation. */
export interface MovePlan {
  household: string;
  /** Other people live there, so its things stay with them. */
  shared: boolean;
  things: number;
  /** The home they join shows another currency, and amounts are not converted. */
  otherCurrency: boolean;
}

/**
 * What accepting an invitation does to the home the person is in now.
 * 'no_home': they have none. 'old_server': a self-hosted server from before
 * household_move_plan, whose merge moves home search and deletes the rest.
 */
export type MoveAnswer = MovePlan | 'no_home' | 'old_server';

export async function fetchMovePlan(supabase: SupabaseClient, invitationId: string): Promise<MoveAnswer> {
  const { data, error } = await supabase.rpc('household_move_plan', { p_invitation: invitationId });
  if (error?.code === 'PGRST202') return 'old_server';
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return 'no_home';
  return { household: row.household || 'Your home', shared: !!row.shared, things: row.things ?? 0, otherCurrency: !!row.other_currency };
}

/** Joins the invitation's household, with the person's own things (`keep`) or without them. */
export async function acceptInvitation(supabase: SupabaseClient, invitationId: string, keep: boolean): Promise<boolean> {
  const { error } = await supabase.rpc(keep ? 'accept_invitation_merge' : 'accept_invitation_abandon', { invitation_id: invitationId });
  return !error;
}

export interface JoinChoice {
  keep: boolean;
  label: string;
  body: string;
}

/** What the accept dialog says and offers. `answer` is null while it loads and when it could not be read. */
export function joinWords(answer: MoveAnswer | null, target: string): { lede: string; choices: JoinChoice[] } {
  const join = (lede: string, body: string) => ({ lede, choices: [{ keep: true, label: `Join ${target}`, body }] });
  if (answer === 'no_home') return join('You have no home here yet.', `You share everything in ${target} from now on.`);
  const fresh: JoinChoice = {
    keep: false,
    label: 'Start Fresh',
    body: 'Delete all your existing data and join with a clean slate. This cannot be undone.',
  };
  if (answer === 'old_server') {
    return {
      lede: 'This server runs an older version of Rooftap. Update it first to bring everything with you.',
      choices: [
        { keep: true, label: 'Merge Data', body: 'Move only your home search: homes, agents, checklists and saved searches. Everything else in your home is deleted.' },
        fresh,
      ],
    };
  }
  const money = answer?.otherCurrency ? ` ${target} uses another currency: your amounts keep their numbers and are not converted.` : '';
  if (answer?.shared) {
    return join(
      `You leave ${answer.household} when you join.`,
      `What ${answer.household} shares stays with the people still in it. Your Just me things come with you.${money}`,
    );
  }
  if (answer?.things === 0) return join(`${answer.household} has nothing in it yet.`, `You share everything in ${target} from now on.`);
  const home = answer?.household ?? 'your home';
  return {
    lede: answer
      ? `${home} has ${answer.things} ${answer.things === 1 ? 'thing' : 'things'} in it. Choose what happens to them.`
      : 'Choose what happens to the things in your home.',
    choices: [
      {
        keep: true,
        label: 'Merge Data',
        body: `Move everything in ${home} into ${target}: to-dos, groceries, costs, recipes, files and the rest. Connections like Home Assistant or your own AI key need setting up again.${money}`,
      },
      fresh,
    ],
  };
}

/** Words both apps use for invites. Hearth copy: no em dashes, no emoji. */
export const INVITE_COPY = {
  title: 'Invite someone',
  lede: 'Anyone with this link can join your home, also without an account. It works for 30 days.',
  notOwner: 'Only an owner of this home can invite people. Ask them for the link.',
  share: (household: string, url: string) => `Join ${household} on Rooftap: ${url}`,
  renewConfirm: 'Make a new link? The old link stops working.',
  stopConfirm: 'Turn this link off? Nobody can join with it after that.',
  expired: 'This invite link has run out. Ask for a new one.',
  notFound: 'This invite link does not work any more. Ask for a new one.',
  invited: (household: string) =>
    `Your own home has things in it. To join ${household}, open Settings, then Home, and accept the invitation there. You then choose what happens to your things.`,
  confirmEmail: (email: string, household: string) =>
    `We sent a link to ${email}. Open it, sign in, and you can join ${household}.`,
} as const;

/** How long the link has left, read mid-sentence ("Works for 12 more days"). */
export function inviteLinkLifeLabel(expiresAt: string, now = Date.now()): string {
  const days = Math.ceil((new Date(expiresAt).getTime() - now) / 86_400_000);
  if (days <= 0) return 'Ran out';
  if (days === 1) return 'Works until tomorrow';
  return `Works for ${days} more days`;
}
