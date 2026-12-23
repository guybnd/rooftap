import { configureSettingNotSaved, configureSettingsApp } from '@homeup/core';
import { toast } from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';

configureSettingNotSaved((message) => toast.error(message));

/** What core's settings hooks need from this app. */
export function useSettingsApp() {
  const { refresh } = useDataCache();
  return { client: getCurrentSupabaseClient, refresh };
}

configureSettingsApp(useSettingsApp);

export { useSaveSettings } from '@homeup/core';
