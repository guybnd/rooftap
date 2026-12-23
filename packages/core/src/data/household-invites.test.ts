import { describe, expect, it } from 'vitest';
import { acceptInvitation, fetchMovePlan, inviteLinkLifeLabel, inviteTokenFrom, inviteUrl, joinWords } from './household-invites';
import { authSettingsFrom, deletionPlanLines } from '../auth/account';

const TOKEN = '0123456789abcdef0123456789abcdef';

describe('invite links', () => {
  it('builds the link on the server origin', () => {
    expect(inviteUrl('https://home.example.com/', TOKEN)).toBe(`https://home.example.com/join/${TOKEN}`);
  });

  it('reads the token from a pasted link or a bare token', () => {
    expect(inviteTokenFrom(`https://home.example.com/join/${TOKEN}`)).toBe(TOKEN);
    expect(inviteTokenFrom(`https://home.example.com/join/${TOKEN}?x=1`)).toBe(TOKEN);
    expect(inviteTokenFrom(` ${TOKEN.toUpperCase()} `)).toBe(TOKEN);
    expect(inviteTokenFrom('https://home.example.com/join/short')).toBeNull();
    expect(inviteTokenFrom(`${TOKEN}0`)).toBeNull();
  });

  it('says how long a link has left', () => {
    const now = Date.parse('2026-11-10T00:00:00Z');
    expect(inviteLinkLifeLabel('2026-11-20T00:00:00Z', now)).toBe('Works for 10 more days');
    expect(inviteLinkLifeLabel('2026-11-10T12:00:00Z', now)).toBe('Works until tomorrow');
    expect(inviteLinkLifeLabel('2026-11-09T00:00:00Z', now)).toBe('Ran out');
  });
});

describe('accepting an invitation', () => {
  const client = (data: unknown, error: { code?: string; message: string } | null = null) => {
    const calls: unknown[][] = [];
    return { calls, supabase: { rpc: async (...args: unknown[]) => (calls.push(args), { data, error }) } as never };
  };

  it('reads what the home the person leaves has in it', async () => {
    const plan = client([{ household: 'Flat', shared: false, things: 12, other_currency: true }]);
    expect(await fetchMovePlan(plan.supabase, 'inv')).toEqual({ household: 'Flat', shared: false, things: 12, otherCurrency: true });
    expect(plan.calls).toEqual([['household_move_plan', { p_invitation: 'inv' }]]);
    expect(await fetchMovePlan(client([]).supabase, 'inv')).toBe('no_home');
    expect(await fetchMovePlan(client(null, { code: 'PGRST202', message: 'no such function' }).supabase, 'inv')).toBe('old_server');
    await expect(fetchMovePlan(client(null, { message: 'offline' }).supabase, 'inv')).rejects.toThrow('offline');
  });

  it('says that merging moves everything, not only home search', () => {
    const { lede, choices } = joinWords({ household: 'Flat', shared: false, things: 12, otherCurrency: false }, 'Beach house');
    expect(lede).toBe('Flat has 12 things in it. Choose what happens to them.');
    expect(choices.map((c) => [c.keep, c.label])).toEqual([[true, 'Merge Data'], [false, 'Start Fresh']]);
    expect(choices[0].body).toContain('Move everything in Flat into Beach house');
  });

  it('never offers to delete or move the things of a home other people live in', () => {
    const { lede, choices } = joinWords({ household: 'Flat', shared: true, things: 12, otherCurrency: false }, 'Beach house');
    expect(lede).toBe('You leave Flat when you join.');
    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({ keep: true, label: 'Join Beach house' });
    expect(choices[0].body).toContain('stays with the people still in it');
  });

  it('asks nothing of a person with nothing to move', () => {
    expect(joinWords({ household: 'Flat', shared: false, things: 0, otherCurrency: false }, 'Beach house').choices.map((c) => c.keep)).toEqual([true]);
    expect(joinWords('no_home', 'Beach house').choices.map((c) => c.keep)).toEqual([true]);
  });

  it('says that amounts keep their numbers when the two homes use different currencies', () => {
    const words = (shared: boolean, otherCurrency: boolean) => joinWords({ household: 'Flat', shared, things: 3, otherCurrency }, 'Beach house').choices[0].body;
    for (const shared of [true, false]) {
      expect(words(shared, true)).toBe(`${words(shared, false)} Beach house uses another currency: your amounts keep their numbers and are not converted.`);
    }
  });

  it('warns on an older server, where merging still deletes most things', () => {
    const { choices } = joinWords('old_server', 'Beach house');
    expect(choices[0].body).toContain('Everything else in your home is deleted');
  });

  it('still offers both ways when the plan could not be read', () => {
    expect(joinWords(null, 'Beach house').choices.map((c) => c.keep)).toEqual([true, false]);
  });

  it('calls merge to keep the things and abandon to leave them', async () => {
    const { calls, supabase } = client(null);
    expect(await acceptInvitation(supabase, 'inv', true)).toBe(true);
    expect(await acceptInvitation(supabase, 'inv', false)).toBe(true);
    expect(calls).toEqual([
      ['accept_invitation_merge', { invitation_id: 'inv' }],
      ['accept_invitation_abandon', { invitation_id: 'inv' }],
    ]);
    expect(await acceptInvitation(client(null, { message: 'expired' }).supabase, 'inv', true)).toBe(false);
  });
});

describe('auth settings', () => {
  it('reads sign-up and email from the auth server', () => {
    expect(authSettingsFrom({ disable_signup: false, mailer_autoconfirm: false, external: { email: true } })).toEqual({ signupOpen: true, sendsEmail: true });
    // The stock self-hosted stack: closed, and no mailer.
    expect(authSettingsFrom({ disable_signup: true, mailer_autoconfirm: true, external: { email: true } })).toEqual({ signupOpen: false, sendsEmail: false });
    expect(authSettingsFrom({ disable_signup: false, mailer_autoconfirm: false, external: { email: false } })).toEqual({ signupOpen: false, sendsEmail: false });
    expect(authSettingsFrom(null)).toBeNull();
  });

  it('names what deleting an account does to each home', () => {
    expect(
      deletionPlanLines([
        { household: 'Flat', outcome: 'deleted', heir: null },
        { household: 'Home', outcome: 'handed_over', heir: 'Sam' },
      ]),
    ).toEqual([
      'Flat and everything in it is deleted, because you are its only member.',
      'Home stays. Sam looks after it, and what you added stays with it.',
    ]);
  });
});
