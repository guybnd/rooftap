'use client';

// The way into a module helper's chat (core module-helpers.ts) from its
// module's screen. Since the Dec 5 review the helper has no badge in the
// screen's head: holding the roof button opens this page's helper (core
// holdChoices), and the screen's More menu carries a row for it with the
// brief's count. Null while the Assistant is off or the server is too old for
// helper chats. Native twin: apps/mobile/src/components/helper-button.tsx.
import { briefCount, helperAvailable, moduleHelper, openAssistantPopup, useHelperBrief, useModules } from "@homeup/core";
import { useRouter } from "next/navigation";
import { RooftapTile } from "@/components/brand/rooftap-mark";
import { MenuItem } from "@/app/setup/pop-menu";
import { useDataCache } from "@/lib/data-cache";

export interface HelperEntry {
  label: string;
  /** "5 to look at", or null when the brief has nothing new. */
  detail: string | null;
  open: () => void;
}

export function useHelperEntry(module: string): HelperEntry | null {
  const router = useRouter();
  const modules = useModules();
  const { group, currentUserId } = useDataCache();
  const on = helperAvailable(module, (id) => modules.isEnabled(id)) && modules.server("assistant.helpers");
  const state = useHelperBrief({ helper: on ? module : null, groupId: group?.id, currentUserId });
  const helper = moduleHelper(module);
  if (!on || !helper) return null;
  const count = briefCount(state?.brief);
  return {
    label: helper.label,
    detail: count > 0 ? `${count} to look at` : null,
    open: () => {
      if (!openAssistantPopup({ helper: module })) router.push("/assistant");
    },
  };
}

/** The helper's row in a screen's More pop menu. */
export function HelperMenuItem({ entry, close }: { entry: HelperEntry | null; close: () => void }) {
  if (!entry) return null;
  return (
    <MenuItem
      icon={<RooftapTile size="sm" />}
      onClick={() => {
        close();
        entry.open();
      }}
      trailing={entry.detail ? <span className="text-xs font-medium tabular-nums text-primary">{entry.detail}</span> : undefined}
    >
      {entry.label}
    </MenuItem>
  );
}
