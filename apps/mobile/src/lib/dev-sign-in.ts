// Dev sign-in over adb: `node scripts/dev-sign-in.mjs` on the dev PC mints a
// one-time sign-in token with the server's service key and opens
// `mobile://dev-sign-in?token_hash=...&supabase=...` on an emulator. The
// screen at src/app/dev-sign-in.tsx trades the token for a session, so nobody
// types a password into the emulator.
//
// Only the dev variant (com.homeup.mobile.dev, APP_VARIANT=development) and
// the perf build (com.homeup.mobile.perf, APP_VARIANT=perf) accept the link. The package name is baked into the installed APK, so an
// OTA bundle cannot turn this on in the store app. In the store app anyone
// could send a link that signs the phone into their own account and catch
// what the person adds next, so it must stay off there.
//
// The token is single use and expires (the server's OTP expiry, one hour by
// default). The link never carries a password or a service key.
import { authGateway, type AuthClient } from '@homeup/core';

export const DEV_VARIANT_ID = 'com.homeup.mobile.dev';
export const PERF_VARIANT_ID = 'com.homeup.mobile.perf';

export function isDevVariant(applicationId: string | null | undefined): boolean {
  return applicationId === DEV_VARIANT_ID || applicationId === PERF_VARIANT_ID;
}

export interface DevSignInLink {
  tokenHash: string;
  /** The Supabase URL the token belongs to, so a server mismatch shows a clear error. */
  supabaseUrl: string | null;
}

// GoTrue token hashes are hex (sha224 today). Anything else is not ours.
const TOKEN_HASH = /^[a-f0-9]{32,128}$/i;

export function parseDevSignInLink(params: Record<string, string | string[] | undefined>): DevSignInLink | null {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || null;
  const tokenHash = one(params.token_hash);
  if (!tokenHash || !TOKEN_HASH.test(tokenHash)) return null;
  return { tokenHash, supabaseUrl: one(params.supabase) };
}

export function sameSupabase(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (s: string) => s.trim().replace(/\/+$/, '').toLowerCase();
  return !!a && !!b && norm(a) === norm(b);
}

export type DevSignInResult = { status: 'signed-in'; email: string | null } | { status: 'error'; message: string };


/**
 * Trades the token for a session. `getClient` returns the current client. `signOutFirst` runs when someone else is
 * signed in, so switching from the test account to the demo account clears
 * the old session the same way Settings > Sign out does.
 */
export async function completeDevSignIn(
  getClient: () => AuthClient,
  link: DevSignInLink,
  signOutFirst: () => Promise<void>,
): Promise<DevSignInResult> {
  const { data: existing } = await authGateway.getSession(getClient());
  // Sign-out resets the client, so read it again afterwards.
  if (existing.session) await signOutFirst();
  const { data, error } = await authGateway.verifyOtp(getClient(), { token_hash: link.tokenHash, type: 'magiclink' });
  if (error) return { status: 'error', message: error.message };
  if (!data.session) return { status: 'error', message: 'The server gave no session for this link.' };
  return { status: 'signed-in', email: data.session.user?.email ?? null };
}
