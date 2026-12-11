// A username account (name@homeup.local) belongs to nobody outside this
// server, so it can be made at once. An account for a real email address is
// different: made already confirmed with a password someone else picks, a
// later Google sign-in with that email joins it. On a server with open
// sign-up (the hosted one) that would let anyone take over a stranger's
// account before they sign up, so real emails need
// ROOFTAP_MEMBER_EMAIL_ACCOUNTS=on, which the self-host compose file sets.
// Used by the owner's "add a member" route and the invite link route.

import { appEnv } from "@/lib/env";

export function memberEmailAccountsAllowed(): boolean {
  return appEnv.ROOFTAP_MEMBER_EMAIL_ACCOUNTS?.trim().toLowerCase() === "on";
}

export function isUsernameEmail(email: string): boolean {
  return email.toLowerCase().endsWith("@homeup.local");
}
