import { describe, expect, it, vi } from 'vitest';
import { completeDevSignIn, isDevVariant, parseDevSignInLink, sameSupabase } from './dev-sign-in';

const HASH = 'a'.repeat(56);

describe('isDevVariant', () => {
  it('accepts only the dev and perf packages, never the store app', () => {
    expect(isDevVariant('com.homeup.mobile.dev')).toBe(true);
    expect(isDevVariant('com.homeup.mobile.perf')).toBe(true);
    expect(isDevVariant('com.homeup.mobile')).toBe(false);
    expect(isDevVariant('com.homeup.mobile.perfx')).toBe(false);
    expect(isDevVariant(null)).toBe(false);
    expect(isDevVariant(undefined)).toBe(false);
  });
});

describe('parseDevSignInLink', () => {
  it('reads a hex token hash and the Supabase URL', () => {
    expect(parseDevSignInLink({ token_hash: HASH, supabase: 'https://x.supabase.co' })).toEqual({
      tokenHash: HASH,
      supabaseUrl: 'https://x.supabase.co',
    });
  });

  it('refuses a missing or odd token', () => {
    expect(parseDevSignInLink({})).toBeNull();
    expect(parseDevSignInLink({ token_hash: 'short' })).toBeNull();
    expect(parseDevSignInLink({ token_hash: 'not hex '.repeat(8) })).toBeNull();
  });

  it('ignores passwords and tokens other than the hash', () => {
    expect(parseDevSignInLink({ access_token: 'a', refresh_token: 'r', password: 'p' })).toBeNull();
  });
});

describe('sameSupabase', () => {
  it('ignores case and a trailing slash', () => {
    expect(sameSupabase('https://X.supabase.co/', 'https://x.supabase.co')).toBe(true);
    expect(sameSupabase('https://x.supabase.co', 'https://y.supabase.co')).toBe(false);
    expect(sameSupabase(null, 'https://x.supabase.co')).toBe(false);
  });
});

function fakeAuth(opts: { session?: boolean; error?: string } = {}) {
  return {
    getSession: vi.fn(async () => ({ data: { session: opts.session ? {} : null } })),
    verifyOtp: vi.fn(async () =>
      opts.error
        ? { data: { session: null }, error: { message: opts.error } }
        : { data: { session: { user: { email: 'dev@homeup.test' } } }, error: null },
    ),
  };
}

describe('completeDevSignIn', () => {
  it('verifies the token hash as a magic link', async () => {
    const auth = fakeAuth();
    const signOut = vi.fn(async () => {});
    const out = await completeDevSignIn(() => ({ auth }) as never, { tokenHash: HASH, supabaseUrl: null }, signOut);
    expect(out).toEqual({ status: 'signed-in', email: 'dev@homeup.test' });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: HASH, type: 'magiclink' });
    expect(signOut).not.toHaveBeenCalled();
  });

  it('signs the old account out first and uses the fresh client', async () => {
    const before = fakeAuth({ session: true });
    const after = fakeAuth();
    let current = before;
    const signOut = vi.fn(async () => {
      current = after;
    });
    const out = await completeDevSignIn(() => ({ auth: current }) as never, { tokenHash: HASH, supabaseUrl: null }, signOut);
    expect(out.status).toBe('signed-in');
    expect(signOut).toHaveBeenCalledOnce();
    expect(before.verifyOtp).not.toHaveBeenCalled();
    expect(after.verifyOtp).toHaveBeenCalledOnce();
  });

  it('passes the server error on', async () => {
    const auth = fakeAuth({ error: 'Token has expired or is invalid' });
    const out = await completeDevSignIn(() => ({ auth }) as never, { tokenHash: HASH, supabaseUrl: null }, async () => {});
    expect(out).toEqual({ status: 'error', message: 'Token has expired or is invalid' });
  });
});
