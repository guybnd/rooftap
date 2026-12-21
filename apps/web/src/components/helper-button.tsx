'use client';

// The way into a module helper's chat (core module-helpers.ts) from its
// module's screen. Since the Dec 5 review the helper has no badge in the
// screen's head: holding the roof button opens this page's helper (core
// holdChoices), and the screen's More menu carries a row for it with the
// brief's count. Null while the Assistant is off or the server is too old for
// helper chats. Native twin: apps/mobile/src/components/helper-button.tsx.
import { briefCount, helperAvailable, moduleHelper, openAssistantPopup, useHelperBrief, useModules } from "@homeup/core";
import type * as React from "react";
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

/** Whether the page has a helper row at all: cheap, no brief is read. */
export function useHelperOn(module: string): boolean {
  const modules = useModules();
  return helperAvailable(module, (id) => modules.isEnabled(id)) && modules.server("assistant.helpers") && !!moduleHelper(module);
}

/**
 * Reads the helper's brief, so it stays private to this file: a page that
 * called it would load the brief on its first draw and redraw whole when it
 * lands. Pages use useHelperOn plus WithHelperEntry or HelperMenuItem, which
 * read it only while their menu is open (HOUP-979; guard:
 * src/lib/helper-brief-reads.test.ts).
 */
function useHelperEntry(module: string): HelperEntry | null {
  const router = useRouter();
  const { group, currentUserId } = useDataCache();
  const on = useHelperOn(module);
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

/**
 * Draws `children` with the helper's entry (label, count, open), reading the
 * brief only while it is mounted: put it inside a menu or sheet body that
 * mounts on open.
 */
export function WithHelperEntry({ module, children }: { module: string; children: (entry: HelperEntry) => React.ReactNode }) {
  const entry = useHelperEntry(module);
  return entry ? <>{children(entry)}</> : null;
}

/** The helper's row in a page's More pop menu. Its brief loads only while the menu is open. */
export function HelperMenuItem({ module, close }: { module: string; close: () => void }) {
  return <WithHelperEntry module={module}>{(entry) => <HelperMenuItemRow entry={entry} close={close} />}</WithHelperEntry>;
}

function HelperMenuItemRow({ entry, close }: { entry: HelperEntry; close: () => void }) {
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
