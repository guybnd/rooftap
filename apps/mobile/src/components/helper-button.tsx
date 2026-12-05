// The way into a module helper's chat (core module-helpers.ts) from its
// module's screen. Since the Dec 5 review the helper has no badge in the
// screen's head: holding the + opens this screen's helper (core holdChoices),
// and the screen's More menu carries a row for it with the brief's count.
// Null while the Assistant is off or the server is too old for helper chats.
// Web twin: apps/web/src/components/helper-button.tsx.
import { briefCount, helperAvailable, moduleHelper, openAssistantPopup, useHelperBrief, useModules } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useOpenRoute } from '@/lib/tab-routes';

export interface HelperEntry {
  label: string;
  /** "5 to look at", or null when the brief has nothing new. */
  detail: string | null;
  /** The label with its count, for a menu row that has one text slot. */
  menuLabel: string;
  open: () => void;
}

export function useHelperEntry(module: string): HelperEntry | null {
  const modules = useModules();
  const openRoute = useOpenRoute();
  const { group, currentUserId } = useDataCache();
  const on = helperAvailable(module, (id) => modules.isEnabled(id)) && modules.server('assistant.helpers');
  const state = useHelperBrief({ helper: on ? module : null, groupId: group?.id, currentUserId });
  const helper = moduleHelper(module);
  if (!on || !helper) return null;
  const count = briefCount(state?.brief);
  const detail = count > 0 ? `${count} to look at` : null;
  return {
    label: helper.label,
    detail,
    menuLabel: detail ? `${helper.label} · ${detail}` : helper.label,
    open: () => {
      if (!openAssistantPopup({ helper: module })) openRoute('/assistant');
    },
  };
}
