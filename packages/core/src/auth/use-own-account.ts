'use client';

// Settings > You > Name and Password, for both apps. Everything goes through
// the auth gateway: the account is the person's own, so no household rule and
// no table is involved.

import { useEffect, useState } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { dialog } from '../dialog-store';
import { MIN_PASSWORD_LENGTH, checkPassword, isDemoAccount, type AuthServer } from './account';
import { authGateway } from './gateway';
import { reportError } from '../report';

/** Long enough for any name, short enough for every row that shows one. */
export const MAX_NAME_LENGTH = 60;

/** Whether the account signs in with a password. One made with Google has none to change. */
export function hasPassword(user: Pick<User, 'app_metadata'> | null | undefined): boolean {
  const providers = (user?.app_metadata?.providers ?? [user?.app_metadata?.provider]) as unknown[];
  return providers.includes('email');
}

/** What stops this new password, or null. */
export function newPasswordProblem(current: string, next: string): string | null {
  if (next.length < MIN_PASSWORD_LENGTH) return `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (next === current) return 'That is the password you have now. Pick another one.';
  return null;
}

export interface OwnAccount {
  /** The Name row. */
  name: string;
  editName: () => Promise<void>;
  /** The Password row and its sheet; null for an account that has no password. */
  password: {
    open: boolean;
    setOpen: (open: boolean) => void;
    current: string;
    setCurrent: (text: string) => void;
    next: string;
    setNext: (text: string) => void;
    error: string | null;
    saving: boolean;
    canSave: boolean;
    save: () => Promise<void>;
  } | null;
}

/** Null until the account is read, and for the demo account: then the rows don't show. */
export function useOwnAccount({
  client,
  server,
  name,
  refresh,
  say,
}: {
  client: () => SupabaseClient;
  /** Where to check the current password, without touching this device's session. */
  server: () => Promise<AuthServer | null>;
  /** The name the household sees. */
  name: string | null;
  /** Reloads the household's names after a change. */
  refresh: () => unknown;
  say: { success: (message: string) => void; error: (message: string) => void };
}): OwnAccount | null {
  const [user, setUser] = useState<User | null>(null);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    authGateway
      .getSession(client())
      .then(({ data }) => live && setUser(data.session?.user ?? null))
      .catch((e: unknown) => reportError('reading your own account failed:', e));
    return () => {
      live = false;
    };
    // The app has one client; `client` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user || isDemoAccount(user)) return null;

  const editName = async () => {
    const typed = await dialog.prompt({ title: 'Your name', message: 'What the people in your home see.', defaultValue: name ?? '', placeholder: 'Name' });
    const picked = typed?.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH).trim();
    if (!picked || picked === name) return;
    // chosen_name is what a later Google sign-in can't write over.
    const failed = await authGateway.updateUser(client(), { data: { full_name: picked, name: picked, chosen_name: picked } }).then(
      (r) => r.error,
      (e: unknown) => e ?? true,
    );
    if (failed) {
      say.error("Couldn't change your name. Try again");
      return;
    }
    await refresh();
    say.success('Name changed');
  };

  const show = (on: boolean) => {
    setOpen(on);
    // A password never waits in a closed sheet.
    setCurrent('');
    setNext('');
    setError(null);
  };

  const changePassword = async (): Promise<string | null> => {
    const problem = newPasswordProblem(current, next);
    if (problem) return problem;
    const at = await server();
    const answer = at && user.email ? await checkPassword(at, user.email, current) : 'failed';
    if (answer === 'wrong') return "That isn't your current password.";
    if (answer === 'wait') return 'Too many tries. Wait a minute, then try again.';
    if (answer === 'failed') return "Couldn't reach the server. Try again.";
    const { error: refused } = await authGateway.updateUser(client(), { password: next });
    return refused?.message ?? null;
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const problem = await changePassword();
      if (problem) {
        setError(problem);
        return;
      }
      show(false);
      say.success('Password changed');
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return {
    name: name || user.email || '',
    editName,
    password: hasPassword(user)
      ? { open, setOpen: show, current, setCurrent, next, setNext, error, saving, canSave: !!current && !!next, save }
      : null,
  };
}
