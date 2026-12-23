"use client";

import { CHECKLIST_SORT_OPTIONS } from "@homeup/core";
// HOUP-327: account-wide checklist defaults — sink completed items to a
// collapsible band (default on), start that band collapsed (default off),
// and a default sort mode. Persist-then-refresh upsert exactly like
// apps/web/src/components/costs-settings.tsx; applies live, no Save (M4).
// Each list can still override these on this device from its own header menu
// (use-checklist-view-prefs.ts) — these are just the starting point.
import { useDataCache } from "@/lib/data-cache";
import { useSaveSettings } from "@/lib/use-save-settings";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsInset, SettingsLabel, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";
import { type ChecklistSortMode } from "@homeup/core";
import { ListChecks } from "@/components/ui/icons";


export function ChecklistsSettings() {
  const { userSettings } = useDataCache();
  const { save } = useSaveSettings();

  const completedToBottom = userSettings?.checklists_completed_to_bottom ?? true;
  const collapseCompleted = userSettings?.checklists_collapse_completed ?? false;
  const defaultSort = (userSettings?.checklists_default_sort as ChecklistSortMode | null) ?? "manual";

  const toggleCompletedToBottom = (on: boolean) => save({ checklists_completed_to_bottom: on });

  const toggleCollapseCompleted = (on: boolean) => save({ checklists_collapse_completed: on });

  const changeDefaultSort = (mode: ChecklistSortMode) => save({ checklists_default_sort: mode });

  return (
    <SettingsPanel
      icon={ListChecks}
      title="Checklists"
      description="Your defaults on every device. Each list can override them from its own menu."
    >
      <SettingsInset>
        <SettingsSwitchRow
          title="Completed items sink to the bottom"
          checked={completedToBottom}
          onChange={toggleCompletedToBottom}
        />
        <SettingsSwitchRow
          title="Collapse completed by default"
          checked={collapseCompleted}
          onChange={toggleCollapseCompleted}
        />
      </SettingsInset>
      <div className="space-y-1.5">
        <SettingsLabel>Default sort</SettingsLabel>
        <SegmentedControl
          ariaLabel="Default sort"
          options={CHECKLIST_SORT_OPTIONS}
          value={defaultSort}
          onChange={changeDefaultSort}
        />
      </div>
    </SettingsPanel>
  );
}
