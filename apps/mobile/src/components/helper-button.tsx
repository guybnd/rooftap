// The way into a module helper's chat (core module-helpers.ts) from its
// module's screen. Since the Dec 5 review the helper has no badge in the
// screen's head: holding the + opens this screen's helper (core holdChoices),
// and the screen's More menu carries a row for it with the brief's count.
// Null while the Assistant is off or the server is too old for helper chats.
// Web twin: apps/web/src/components/helper-button.tsx.
import { briefCount, helperAvailable, moduleHelper, openAssistantPopup, useHelperBrief, useModules } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useOpenRoute } from '@/lib/tab-routes';
import { ActionMenu, SheetLinkRow, memoRow, type ActionMenuProps } from '@homeup/ui';
import { MessageSquare } from '@homeup/ui/src/icons';
import type * as React from 'react';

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

/**
 * Reads the helper's brief, so it stays private to this file: a screen that
 * called it would load the brief on its first draw and redraw whole when it
 * lands. Screens use useHelperOn plus WithHelperEntry, HelperMenuRow or
 * HelperActionMenu, which read it only while their menu is open (HOUP-966,
 * HOUP-979; guard: apps/web/src/lib/helper-brief-reads.test.ts).
 */
function useHelperEntry(module: string): HelperEntry | null {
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
/** Draws again only when its module or callback changes (ui memoRow), not on every render of the menu around it. */
export const HelperMenuRow = memoRow(HelperMenuRowView);

function HelperMenuRowView({ module, onOpen }: { module: string; onOpen?: () => void }) {
  return (
    <WithHelperEntry module={module}>
      {(helper) => (
        <SheetLinkRow
          Icon={MessageSquare}
          label={helper.label}
          value={helper.detail ?? undefined}
          onPress={() => {
            onOpen?.();
            helper.open();
          }}
        />
      )}
    </WithHelperEntry>
  );
}

/**
 * Draws `children` with the helper's entry (label, count, open), reading the
 * brief only while it is mounted. Put it inside a menu or sheet body that
 * mounts on open, for a row shape HelperMenuRow doesn't draw.
 */
export function WithHelperEntry({ module, children }: { module: string; children: (helper: HelperEntry) => React.ReactNode }) {
  const helper = useHelperEntry(module);
  return helper ? <>{children(helper)}</> : null;
}

/**
 * A screen's More menu drawn with ActionMenu, with the helper as its first
 * item. The brief loads only while the menu is open, so it costs the screen's
 * first draw nothing and its answer redraws this menu, not the screen
 * (HOUP-966, the ActionMenu twin of HelperMenuRow).
 */
export function HelperActionMenu({ module, anchor, onClose, items }: ActionMenuProps & { module: string }) {
  const on = useHelperOn(module);
  if (!on || !anchor) return <ActionMenu anchor={anchor} onClose={onClose} items={items} />;
  return <OpenHelperActionMenu module={module} anchor={anchor} onClose={onClose} items={items} />;
}

function OpenHelperActionMenu({ module, anchor, onClose, items }: ActionMenuProps & { module: string }) {
  const helper = useHelperEntry(module);
  const all = helper
    ? [
        {
          key: 'helper',
          label: helper.menuLabel,
          Icon: MessageSquare,
          onPress: () => {
            onClose();
            helper.open();
          },
        },
        ...items,
      ]
    : items;
  return <ActionMenu anchor={anchor} onClose={onClose} items={all} />;
}
