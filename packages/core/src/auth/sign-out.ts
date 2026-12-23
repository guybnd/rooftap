// Signing out, for both apps: this device only, or every device (for a lost
// phone). Each app then clears its own device and ends its own session
// (web components/sign-out-form.tsx, phone lib/supabase-client.ts).

import type { SupabaseClient } from '@supabase/supabase-js';
import { dialog } from '../dialog-store';
import { reportError } from '../report';
import { isDemoAccount } from './account';
import { authGateway } from './gateway';

export const SIGN_OUT_ROW = { title: 'Sign out' };
export const SIGN_OUT_EVERYWHERE_ROW = { title: 'Sign out everywhere', meta: 'For a lost device' };

/** Ends the other sessions, then the notifications of every device of the account: a lost phone goes quiet too. */
async function endOtherDevices(client: SupabaseClient, me: string | undefined): Promise<boolean> {
  if (!me || (await authGateway.signOutOthers(client)).error) return false;
  const quiet = await Promise.all((['device_push_tokens', 'push_subscriptions'] as const).map((table) => client.from(table).delete().eq('user_id', me)));
  return quiet.every((r) => !r.error);
}

/**
 * Asks, then ends the session of every other device. True when that worked and
 * this device can sign out too. When it didn't, it says so and this device
 * stays signed in to try again: a lost phone may still be open.
 */
export async function signOutOtherDevices(client: SupabaseClient): Promise<boolean> {
  const { data } = await authGateway.getSession(client);
  const user = data.session?.user;
  if (user && isDemoAccount(user)) {
    void dialog.alert("The demo can't do this", 'Other visitors use this account too. Sign out signs out this device.');
    return false;
  }
  const ok = await dialog.confirm({
    title: 'Sign out everywhere?',
    message: 'This device signs out now. Every other device signs out within an hour, and asks for your sign-in after that.',
    confirmLabel: 'Sign out everywhere',
    destructive: true,
  });
  if (!ok) return false;
  try {
    if (await endOtherDevices(client, user?.id)) return true;
  } catch (e) {
    reportError('signing out the other devices failed:', e);
  }
  void dialog.alert("Couldn't sign out your other devices", 'Check your connection and try again.');
  return false;
}
