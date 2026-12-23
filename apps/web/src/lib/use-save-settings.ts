"use client";

import { configureSettingNotSaved, configureSettingsApp } from "@homeup/core";
import { useDataCache } from "@/lib/data-cache";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";

configureSettingNotSaved((message) => toast.error(message));

/** What core's settings hooks need from this app. */
export function useSettingsApp() {
  const { refresh } = useDataCache();
  return { client: createClient, refresh };
}

configureSettingsApp(useSettingsApp);

export { useSaveSettings } from "@homeup/core";
