// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDialogs, resolveDialog } from '../dialog-store';
import { hasPassword, useOwnAccount } from './use-own-account';

let user: Record<string, unknown> | null;
const updateUser = vi.fn(async (_attrs: Record<string, unknown>): Promise<{ error: { message: string } | null }> => ({ error: null }));
const signIn = vi.fn();
const refresh = vi.fn();
const say = { success: vi.fn(), error: vi.fn() };
const client = () =>
  ({ auth: { getSession: async () => ({ data: { session: user && { user } } }), updateUser, signInWithPassword: signIn } }) as unknown as SupabaseClient;
const answer = vi.fn(async () => new Response('{}', { status: 200 }));

async function open() {
  const view = renderHook(() =>
    useOwnAccount({ client, server: async () => ({ url: 'https://auth.example/', anonKey: 'anon' }), name: 'Ava', refresh, say }),
  );
  await act(async () => {});
  return view.result;
}
type View = Awaited<ReturnType<typeof open>>;
async function change(view: View, current: string, next: string) {
  act(() => view.current!.password!.setOpen(true));
  act(() => {
    view.current!.password!.setCurrent(current);
    view.current!.password!.setNext(next);
  });
  await act(() => view.current!.password!.save());
}

beforeEach(() => {
  vi.clearAllMocks();
  answer.mockImplementation(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', answer);
  user = { id: 'u', email: 'ava@example.com', app_metadata: { provider: 'email', providers: ['email'] } };
});
afterEach(() => vi.unstubAllGlobals());

describe('changing your name', () => {
  const rename = async (view: View, typed: string | null) => {
    await act(async () => {
      const done = view.current!.editName();
      const [asked] = getDialogs();
      expect(asked.input?.defaultValue).toBe('Ava');
      resolveDialog(asked.id, typed == null ? null : 1, typed ?? '');
      await done;
    });
  };

  it('saves it where every screen reads names, and where a Google sign-in leaves it alone', async () => {
    await rename(await open(), '  Ava   Stone ');
    expect(updateUser).toHaveBeenCalledWith({ data: { full_name: 'Ava Stone', name: 'Ava Stone', chosen_name: 'Ava Stone' } });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('writes nothing for an empty name, the same one, or a cancel', async () => {
    const view = await open();
    for (const typed of ['  ', 'Ava', null]) await rename(view, typed);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('says so when it failed', async () => {
    updateUser.mockResolvedValueOnce({ error: { message: 'no' } });
    await rename(await open(), 'Noa');
    expect(say.error).toHaveBeenCalledWith("Couldn't change your name. Try again");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('changing your password', () => {
  it('checks the current one first, without a new session on this device', async () => {
    const view = await open();
    await change(view, 'old-one', 'new-one');
    expect(answer).toHaveBeenCalledWith('https://auth.example/auth/v1/token?grant_type=password', expect.objectContaining({ body: JSON.stringify({ email: 'ava@example.com', password: 'old-one' }) }));
    expect(signIn).not.toHaveBeenCalled();
    expect(updateUser).toHaveBeenCalledWith({ password: 'new-one' });
    expect(view.current!.password).toMatchObject({ open: false, current: '', next: '' });
  });

  it.each([
    [400, "That isn't your current password."],
    [429, 'Too many tries. Wait a minute, then try again.'],
    [500, "Couldn't reach the server. Try again."],
  ])('changes nothing when the check answers %i', async (status, words) => {
    answer.mockImplementation(async () => new Response('{}', { status }));
    const view = await open();
    await change(view, 'wrong-one', 'new-one');
    expect(view.current!.password).toMatchObject({ open: true, error: words });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('refuses one that is too short or the same, before asking the server', async () => {
    const view = await open();
    await change(view, 'old-one', 'short');
    expect(view.current!.password!.error).toBe('Use a password of at least 6 characters.');
    await change(view, 'old-one', 'old-one');
    expect(view.current!.password!.error).toBe('That is the password you have now. Pick another one.');
    expect(answer).not.toHaveBeenCalled();
  });

  it('forgets what was typed when the sheet closes', async () => {
    const view = await open();
    act(() => view.current!.password!.setOpen(true));
    act(() => view.current!.password!.setCurrent('old-one'));
    act(() => view.current!.password!.setOpen(false));
    expect(view.current!.password!.current).toBe('');
  });
});

describe('who sees the rows', () => {
  it('a Google account has a name and no password', async () => {
    user = { id: 'u', email: 'ava@example.com', app_metadata: { provider: 'google', providers: ['google'] } };
    const view = await open();
    await waitFor(() => expect(view.current).toMatchObject({ name: 'Ava', password: null }));
    expect(hasPassword({ app_metadata: { provider: 'google', providers: ['google', 'email'] } })).toBe(true);
  });

  it('nobody in the demo, and nobody signed out', async () => {
    user = { id: 'u', app_metadata: { provider: 'email', providers: ['email'], demo_password: 'x' } };
    expect((await open()).current).toBeNull();
    user = null;
    expect((await open()).current).toBeNull();
  });
});
