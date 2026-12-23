'use client';

// Settings > Connectors > Up Bank: the state behind the panel on both apps.
// Each person connects their own Up account with a personal access token and
// chooses what the household sees. The token never comes back from the server.

import { useState } from 'react';
import { appToast } from '../../app-toast';
import { useServerSetting } from '../../data/use-server-setting';
import { useModules } from '../../modules-store';
import type { BankShareMode, UpBankApi, UpBankConnection, UpBankSaveInput, UpBankStatus } from './up-bank';

export const UP_BANK_CONNECTED_HELP =
  'Your Up spending shows in Costs, and the assistant can answer questions about it. Disconnecting removes the transactions Rooftap read from Up.';
export const UP_BANK_DIGEST_HELP =
  "On Sundays the assistant posts the week's shared spending, anything worth a look and the bills ahead in the Household chat.";

const connected = (patch: Partial<UpBankConnection>) => (s: UpBankStatus): UpBankStatus =>
  s.connection ? { ...s, connection: { ...s.connection, ...patch } } : s;

export function useUpBankSettings(api: UpBankApi) {
  const modules = useModules();
  const supported = modules.server('connectors.up-bank');
  const setting = useServerSetting<UpBankStatus>(api.status, { enabled: supported });
  const { value: status, busy, error, change, run, replace } = setting;
  const [editing, setEditing] = useState(false);
  const [token, setToken] = useState('');

  const connection = status?.connection ?? null;
  const save = (patch: UpBankSaveInput, shows: Partial<UpBankConnection>, done?: () => void) => {
    if (connection) void change(connected(shows), () => api.save(patch), { done });
  };

  return {
    supported,
    status,
    connection,
    busy: busy !== null,
    error,
    editing,
    setEditing,
    token,
    setToken,
    /** The server knows more than sharing on or off. */
    modes: modules.server('connectors.up-bank-sharing'),
    shareMode: connection ? (connection.shareMode ?? (connection.shared ? 'all' : 'none')) : null,
    autoFiling: modules.server('connectors.up-bank-auto'),
    /** The digest is an Assistant message, so it needs the Assistant on. */
    digest: modules.server('connectors.up-bank-digest') && modules.isEnabled('assistant'),
    showForm: !!status && status.allowed && status.canStore && (!connection || editing),
    connect: () =>
      run(
        async () => {
          replace(await api.save({ token }));
          setEditing(false);
          setToken('');
          appToast.success(connection ? 'Up token updated' : 'Up connected');
        },
        { failed: "Couldn't connect.", show: 'inline' },
      ),
    disconnect: () =>
      run(
        async () => {
          await api.disconnect();
          replace((s) => ({ ...s, connection: null }));
          appToast.message('Up disconnected.');
        },
        { failed: 'Could not disconnect.' },
      ),
    setShared: (shared: boolean) => save({ shared }, { shared }),
    setShareMode: (shareMode: BankShareMode) => save({ shareMode }, { shareMode, shared: shareMode !== 'none' }),
    setAutoCosts: (autoCosts: boolean) =>
      save({ autoCosts }, { autoCosts }, () => autoCosts && appToast.success('Joint payments are being filed in Costs')),
    setWeeklyDigest: (weeklyDigest: boolean) => save({ weeklyDigest }, { weeklyDigest }),
  };
}
