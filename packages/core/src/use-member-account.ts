'use client';

// Settings > Users on both apps (household owners): makes an account for
// someone without an email invitation, and shows its password once.

import { useState } from 'react';
import type { ApiClient } from './api-client';
import { useServerWork } from './data/use-server-setting';
import type { CreatedAccount } from './settings-parts';

const EMPTY = { identifier: '', password: '', displayName: '' };

export function useMemberAccount(api: Pick<ApiClient, 'json'>, groupId: string | undefined, refresh: () => void | Promise<void>) {
  const [form, setForm] = useState(EMPTY);
  const [created, setCreated] = useState<CreatedAccount | null>(null);
  const { busy, error, setError, run } = useServerWork();
  return {
    ...form,
    set: (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch })),
    busy: busy !== null,
    error,
    /** The new account, until the person closes it. */
    created,
    closeCreated: () => setCreated(null),
    create: async () => {
      if (!form.identifier.trim() || form.password.length < 6) {
        setError('Enter a username or email, and a password of at least 6 characters.');
        return;
      }
      await run(
        async () => {
          const { email, password, displayName } = await api.json<CreatedAccount>('/api/admin/users', {
            method: 'POST',
            body: JSON.stringify({ groupId, ...form }),
          });
          setCreated({ email, password, displayName });
          setForm(EMPTY);
          await refresh();
        },
        { failed: 'Could not create user.', show: 'inline' },
      );
    },
  };
}
