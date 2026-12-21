// The way into a module helper's chat (core module-helpers.ts) from its
// module's screen. Since the Dec 5 review the helper has no badge in the
// screen's head: holding the + opens this screen's helper (core holdChoices),
// and the screen's More menu carries a row for it with the brief's count.
// Null while the Assistant is off or the server is too old for helper chats.
// Web twin: apps/web/src/components/helper-button.tsx.
import { briefCount, helperAvailable, moduleHelper, openAssistantPopup, useHelperBrief, useModules } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useOpenRoute } from '@/lib/tab-routes';
import { SheetLinkRow } from '@homeup/ui';
import { MessageSquare } from '@homeup/ui/src/icons';

export interface HelperEntry {
  label: string;
  /** "5 to look at", or null when the brief has nothing new. */
  detail: string | null;
  /** The label with its count, for a menu row that has one text slot. */
  menuLabel: string;
  open: () => void;
}

/** Whether the screen has a helper row at all: cheap, no brief is read. */
export function useHelperOn(module: string): boolean {
  const modules = useModules();
  return helperAvailable(module, (id) => modules.isEnabled(id)) && modules.server('assistant.helpers') && !!moduleHelper(module);
}

export function useHelperEntry(module: string): HelperEntry | null {
  const openRoute = useOpenRoute();
  const { group, currentUserId } = useDataCache();
  const on = useHelperOn(module);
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

/**
 * The helper's row in a More sheet drawn with SheetLinkRow. It reads the
 * helper's brief itself, so the brief (stores and sums for the count) loads
 * only while the sheet is open, not on the screen's first draw, and its
 * answer redraws this row, not the whole screen (HOUP-967). Render it only
 * when useHelperOn is true, so a list's dividers don't count an empty row.
 */
export function HelperMenuRow({ module, onOpen }: { module: string; onOpen?: () => void }) {
  const helper = useHelperEntry(module);
  if (!helper) return null;
  return (
    <SheetLinkRow
      Icon={MessageSquare}
      label={helper.label}
      value={helper.detail ?? undefined}
      onPress={() => {
        onOpen?.();
        helper.open();
      }}
    />
  );
}
