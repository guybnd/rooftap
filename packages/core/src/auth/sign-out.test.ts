import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDialogs, resolveDialog } from '../dialog-store';
import { authGateway } from './gateway';
import { signOutOtherDevices } from './sign-out';

const signOut = vi.fn(async (_o?: { scope?: string }): Promise<{ error: unknown }> => ({ error: null }));
const quieted: string[] = [];
let pushError: unknown = null;
let app_metadata: Record<string, unknown> = {};
const client = {
  auth: { signOut, getSession: async () => ({ data: { session: { user: { id: 'me', app_metadata } } } }) },
  from: (table: string) => ({ delete: () => ({ eq: async (_c: string, id: string) => (quieted.push(`${table}:${id}`), { error: pushError }) }) }),
} as unknown as SupabaseClient;
beforeEach(() => {
  signOut.mockClear();
  quieted.length = 0;
  pushError = null;
  app_metadata = {};
});

const run = async (pick: 'yes' | 'no') => {
  const done = signOutOtherDevices(client);
  await vi.waitFor(() => expect(getDialogs()).toHaveLength(1));
  const [asked] = getDialogs();
  const at = asked.buttons.findIndex((b) => (pick === 'yes' ? b.style === 'destructive' : b.style === 'cancel'));
  resolveDialog(asked.id, at);
  return done;
};

describe('signing out', () => {
  it("ends this device's session only, never every one by default", async () => {
    await authGateway.signOut(client);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('everywhere: ends the others first, so this device leaves only when that worked', async () => {
    expect(await run('yes')).toBe(true);
    expect(signOut.mock.calls).toEqual([[{ scope: 'others' }]]);
    // A lost phone stops showing notifications too.
    expect(quieted).toEqual(['device_push_tokens:me', 'push_subscriptions:me']);
  });

  it('everywhere: is not for a visitor of the shared demo', async () => {
    app_metadata = { demo_password: 'x' };
    expect(await signOutOtherDevices(client)).toBe(false);
    const [told] = getDialogs();
    expect(told.title).toBe("The demo can't do this");
    resolveDialog(told.id, 0);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('everywhere: a cancel changes nothing', async () => {
    expect(await run('no')).toBe(false);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('everywhere: says so when a lost phone could still get notifications', async () => {
    pushError = new Error('no');
    expect(await run('yes')).toBe(false);
    resolveDialog(getDialogs()[0].id, 0);
  });

  it.each([['refused', async () => ({ error: new Error('no') })], ['offline', async () => Promise.reject(new Error('offline'))]])(
    'everywhere: says so and stays signed in when %s',
    async (_why, answer) => {
      signOut.mockImplementationOnce(answer);
      expect(await run('yes')).toBe(false);
      const [told] = getDialogs();
      expect(told.title).toBe("Couldn't sign out your other devices");
      resolveDialog(told.id, 0);
    },
  );
});
