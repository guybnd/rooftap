'use client';

// Settings > AI keys on both apps: a household's own keys for the AI services.

import { useState } from 'react';
import { AI_KEY_PROVIDERS, householdAiKeysShown, type AiKeyProvider, type HouseholdAiKeysStatus } from './ai-keys';
import { appToast } from './app-toast';
import { errorText } from './error-text';
import { SAVE_REFUSED, useServerSetting } from './data/use-server-setting';
import { useModules } from './modules-store';
import type { ApiClient } from './api-client';
import { serverSettingsApi } from './server-settings-api';

export function useHouseholdAiKeys(client: Pick<ApiClient, 'json'>) {
  const api = serverSettingsApi(client);
  const supported = useModules().server('ai.household-keys');
  const { value: status, failed, reload } = useServerSetting<HouseholdAiKeysStatus>(api.householdAiKeys, { enabled: supported });
  const [drafts, setDrafts] = useState<Partial<Record<AiKeyProvider, string>>>({});
  const [busy, setBusy] = useState<AiKeyProvider | null>(null);
  const [rowError, setRowError] = useState<{ provider: AiKeyProvider; message: string } | null>(null);

  const run = async (provider: AiKeyProvider, work: () => Promise<unknown>, said: string) => {
    setBusy(provider);
    setRowError(null);
    try {
      await work();
      setDrafts((prev) => ({ ...prev, [provider]: '' }));
      appToast.success(said);
      await reload();
    } catch (err) {
      setRowError({ provider, message: errorText(err, SAVE_REFUSED) });
    } finally {
      setBusy(null);
    }
  };

  return {
    supported,
    status,
    failed,
    /** The server's own keys cover this household (self-hosted, or its operator): nothing to add here. */
    hidden: !!status && !householdAiKeysShown(status),
    /** When the server's keys cover the household, only keys saved earlier show, to remove. */
    canAdd: !!status && status.isOwner && !status.serverKeysCover,
    providers: status?.serverKeysCover ? AI_KEY_PROVIDERS.filter((p) => status.keys.some((k) => k.provider === p)) : AI_KEY_PROVIDERS,
    drafts,
    setDraft: (provider: AiKeyProvider, key: string) => setDrafts((prev) => ({ ...prev, [provider]: key })),
    busy,
    rowError,
    save: (provider: AiKeyProvider) => run(provider, () => api.saveHouseholdAiKey(provider, drafts[provider] ?? ''), 'Key saved'),
    remove: (provider: AiKeyProvider) => run(provider, () => api.removeHouseholdAiKey(provider), 'Key removed'),
  };
}
