'use client';

// Settings > Feedback on both apps (server operators only): what people sent
// the Rooftap team, and crash reports.

import type { FeedbackInbox, FeedbackItem } from './modules/assistant/feedback';
import { SAVE_REFUSED, useServerSetting } from './data/use-server-setting';
import type { ApiClient } from './api-client';
import { serverSettingsApi } from './server-settings-api';

export function useFeedbackInbox(client: Pick<ApiClient, 'json'>) {
  const api = serverSettingsApi(client);
  const { value, hidden, busy, run, replace } = useServerSetting<FeedbackInbox>(api.feedbackInbox);
  // Operators only: nothing shows until the server says this person is one.
  const inbox = hidden ? null : value;
  const save = (what: string, work: () => Promise<FeedbackInbox>) =>
    void run(async () => replace(await work()), { what, failed: SAVE_REFUSED });
  return {
    inbox,
    open: inbox?.items.filter((i) => !i.done) ?? [],
    done: inbox?.items.filter((i) => i.done) ?? [],
    /** The id of the item being saved, or 'sharing'. */
    busy,
    share: (crashSharing: 'share' | 'off') => save('sharing', () => api.setCrashSharing(crashSharing)),
    toggle: (item: FeedbackItem) => save(item.id, () => api.setFeedbackDone(item.id, !item.done)),
  };
}
