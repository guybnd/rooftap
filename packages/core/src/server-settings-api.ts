// The settings panels only a server's operator, or a household's owner, sees:
// the calls behind AI providers, a household's own AI keys, and the feedback
// inbox. One client for both apps, over each app's API client.

import type { ApiClient } from './api-client';
import type { AiKeyProvider, HouseholdAiKeysStatus } from './ai-keys';
import type { AiProvidersStatus, AiServerSettings } from './ai-providers';
import type { FeedbackInbox } from './modules/assistant/feedback';

type Api = Pick<ApiClient, 'json'>;

const clients = new WeakMap<Api, ServerSettingsApi>();

/** The calls over an app's API client, made once for each. */
export function serverSettingsApi(api: Api): ServerSettingsApi {
  let client = clients.get(api);
  if (!client) clients.set(api, (client = createServerSettingsApi(api)));
  return client;
}

function createServerSettingsApi(api: Api) {
  const send = <T>(path: string, method: string, body: unknown) =>
    api.json<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return {
    householdAiKeys: () => api.json<HouseholdAiKeysStatus>('/api/ai-keys'),
    saveHouseholdAiKey: (provider: AiKeyProvider, key: string) => send<unknown>('/api/ai-keys', 'PUT', { provider, key }),
    removeHouseholdAiKey: (provider: AiKeyProvider) => api.json<unknown>(`/api/ai-keys?provider=${provider}`, { method: 'DELETE' }),

    /** Server operators only: 403 for anyone else, 404 from a server before this panel. */
    aiProviders: () => api.json<AiProvidersStatus>('/api/admin/ai-providers'),
    saveAiProviders: (body: { settings: AiServerSettings } | { key: { provider: string; value: string } }) =>
      send<AiProvidersStatus>('/api/admin/ai-providers', 'PUT', body),
    /** Whether this server has the AI providers panel, so the API keys panel can step aside. */
    hasAiProvidersPanel: () =>
      api.json<AiProvidersStatus>('/api/admin/ai-providers').then(
        () => true,
        () => false,
      ),

    /** Server operators only, as above. */
    feedbackInbox: () => api.json<FeedbackInbox>('/api/admin/feedback'),
    /** Marks one piece of feedback dealt with, or back to new; answers the inbox. */
    setFeedbackDone: (id: string, done: boolean) => send<FeedbackInbox>('/api/admin/feedback', 'PATCH', { id, done }),
    /** The operator's answer to "Share crash reports with the Rooftap team?"; answers the inbox. */
    setCrashSharing: (crashSharing: 'share' | 'off') => send<FeedbackInbox>('/api/admin/feedback', 'PATCH', { crashSharing }),
  };
}

export type ServerSettingsApi = ReturnType<typeof createServerSettingsApi>;
