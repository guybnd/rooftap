// Sign-in in one place (HOUP-863, gateway audit). Every sign-in call in the
// apps and core goes through `authGateway`: who is signed in, the session
// and its token, signing in and out, password and email links, and the
// server's account admin. Today each one hands the call to Supabase Auth on
// the client it is given; another sign-in provider changes this file only.
// apps/web auth-calls.test.ts fails a direct `.auth.` call anywhere else.
//
// Each function takes the Supabase client first and otherwise has the same
// arguments and answer as the Supabase call it wraps, so callers did not
// change shape.
import type { AuthChangeEvent, Session, SupabaseClient } from '@supabase/supabase-js';

/** Anything with Supabase's `auth` (a typed client, the server client, a test stub). */
export type AuthClient = Pick<SupabaseClient, 'auth'>;
type Auth = SupabaseClient['auth'];
type Admin = Auth['admin'];

export const authGateway = {
  /** The signed-in person, checked with the server. */
  getUser: (c: AuthClient, ...a: Parameters<Auth['getUser']>) => c.auth.getUser(...a),
  /** The stored session (no server round trip): its user and access token. */
  getSession: (c: AuthClient) => c.auth.getSession(),
  /** Calls `callback` on sign-in, sign-out and token refresh; answers the subscription to stop it. */
  onAuthStateChange: (c: AuthClient, callback: (event: AuthChangeEvent, session: Session | null) => void) =>
    c.auth.onAuthStateChange(callback),
  signInWithPassword: (c: AuthClient, ...a: Parameters<Auth['signInWithPassword']>) => c.auth.signInWithPassword(...a),
  signInWithOAuth: (c: AuthClient, ...a: Parameters<Auth['signInWithOAuth']>) => c.auth.signInWithOAuth(...a),
  signUp: (c: AuthClient, ...a: Parameters<Auth['signUp']>) => c.auth.signUp(...a),
  /** Ends this device's session only. (Supabase's own default ends every session of the account.) */
  signOut: (c: AuthClient) => c.auth.signOut({ scope: 'local' }),
  /** Ends every session of the account but this one. Refresh stops at once; an access token out there lasts up to an hour. */
  signOutOthers: (c: AuthClient) => c.auth.signOut({ scope: 'others' }),
  /** Finishes a sign-in link or Google sign-in that came back with a code. */
  exchangeCodeForSession: (c: AuthClient, ...a: Parameters<Auth['exchangeCodeForSession']>) => c.auth.exchangeCodeForSession(...a),
  verifyOtp: (c: AuthClient, ...a: Parameters<Auth['verifyOtp']>) => c.auth.verifyOtp(...a),
  resetPasswordForEmail: (c: AuthClient, ...a: Parameters<Auth['resetPasswordForEmail']>) => c.auth.resetPasswordForEmail(...a),
  updateUser: (c: AuthClient, ...a: Parameters<Auth['updateUser']>) => c.auth.updateUser(...a),
  /** The phone pauses token refresh in the background and resumes it in front. */
  startAutoRefresh: (c: AuthClient) => c.auth.startAutoRefresh(),
  stopAutoRefresh: (c: AuthClient) => c.auth.stopAutoRefresh(),

  /** Account admin: server code with the service-role client only. */
  admin: {
    createUser: (c: AuthClient, ...a: Parameters<Admin['createUser']>) => c.auth.admin.createUser(...a),
    deleteUser: (c: AuthClient, ...a: Parameters<Admin['deleteUser']>) => c.auth.admin.deleteUser(...a),
    generateLink: (c: AuthClient, ...a: Parameters<Admin['generateLink']>) => c.auth.admin.generateLink(...a),
    getUserById: (c: AuthClient, ...a: Parameters<Admin['getUserById']>) => c.auth.admin.getUserById(...a),
    listUsers: (c: AuthClient, ...a: Parameters<Admin['listUsers']>) => c.auth.admin.listUsers(...a),
    updateUserById: (c: AuthClient, ...a: Parameters<Admin['updateUserById']>) => c.auth.admin.updateUserById(...a),
  },
};
