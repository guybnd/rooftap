'use client';

// Settings > AI providers on both apps (server operators only): the server's
// AI keys, custom providers, the model for each job and the models households
// may pick. The rules live in ai-providers.ts; this holds the panel's state.

import { useMemo, useState } from 'react';
import { splitModelIds, withCustomProvider, withExtraModel, type AiProvidersStatus, type AiServerSettings } from './ai-providers';
import { appToast } from './app-toast';
import { errorText } from './error-text';
import { useServerSetting } from './data/use-server-setting';
import type { ApiClient } from './api-client';
import { serverSettingsApi } from './server-settings-api';

const NO_CUSTOM = { label: '', baseURL: '', key: '', models: '' };

export function useAiProviders(client: Pick<ApiClient, 'json'>) {
  const api = serverSettingsApi(client);
  const { value, hidden, busy, change, replace } = useServerSetting<AiProvidersStatus>(api.aiProviders);
  // Operators only: nothing shows until the server says this person is one.
  const status = hidden ? null : value;
  const [keyBusy, setKeyBusy] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState(NO_CUSTOM);
  const [extra, setExtra] = useState({ provider: '', id: '' });

  /** Changes the settings as they are when the save goes out, so two quick changes both stay. */
  const save = (edit: (settings: AiServerSettings) => AiServerSettings, what = 'settings') =>
    change((s) => ({ ...s, settings: edit(s.settings) }), (next) => api.saveAiProviders({ settings: next.settings }), { what });

  const saveKey = async (provider: string, key: string) => {
    setKeyBusy(provider);
    try {
      replace(await api.saveAiProviders({ key: { provider, value: key } }));
      setDrafts((d) => ({ ...d, [provider]: '' }));
      appToast.success('Key saved');
    } catch (err) {
      appToast.error('Key not saved', { description: errorText(err, '') || undefined });
    } finally {
      setKeyBusy(null);
    }
  };

  /** The models this server has a key for. */
  const ready = useMemo(() => {
    const keyed = new Set(status?.providers.filter((p) => p.isSet || !p.builtIn).map((p) => p.id) ?? []);
    return status?.models.filter((m) => keyed.has(m.provider)) ?? [];
  }, [status]);

  return {
    status,
    ready,
    /** A settings change is on its way. */
    saving: busy === 'settings',
    save: (edit: (settings: AiServerSettings) => AiServerSettings) => void save(edit),
    key: (provider: string) => ({
      draft: drafts[provider] ?? '',
      type: (key: string) => setDrafts((d) => ({ ...d, [provider]: key })),
      busy: keyBusy === provider,
      canSave: keyBusy !== provider && !!drafts[provider]?.trim(),
      save: () => void saveKey(provider, (drafts[provider] ?? '').trim()),
    }),
    adding,
    setAdding,
    custom,
    setCustom: (patch: Partial<typeof NO_CUSTOM>) => setCustom((c) => ({ ...c, ...patch })),
    addingCustom: busy === 'custom',
    addCustom: async () => {
      const models = splitModelIds(custom.models);
      if (!status || !custom.label.trim() || !/^https?:\/\//i.test(custom.baseURL.trim()) || models.length === 0) {
        appToast.error('Add a name, an address starting with http, and at least one model.');
        return;
      }
      let id = '';
      const saved = await save((s) => {
        const next = withCustomProvider(s, custom.label, custom.baseURL, models);
        id = next.custom[next.custom.length - 1].id;
        return next;
      }, 'custom');
      // Refused: what was typed stays, to try again.
      if (!saved) return;
      if (custom.key.trim()) await saveKey(id, custom.key.trim());
      setCustom(NO_CUSTOM);
      setAdding(false);
    },
    extra,
    setExtra: (patch: Partial<typeof extra>) => setExtra((x) => ({ ...x, ...patch })),
    addExtra: () => {
      void save((s) => withExtraModel(s, extra.provider, extra.id));
      setExtra({ provider: extra.provider, id: '' });
    },
  };
}
