// HOUP-327: account-wide checklist defaults — sink completed items to a
// collapsible band (default on), start that band collapsed (default off),
// and a default sort mode. Persist-then-refresh upsert exactly like
// apps/mobile/src/features/settings/panels/costs-settings.tsx and
// section-preferences.tsx; applies live, no Save (M4). Each list can still
// override these on this device from its own header menu
// (use-checklist-view-prefs.ts) — these are just the starting point.
import { CHECKLIST_SORT_OPTIONS } from "@homeup/core";
import * as React from 'react';
import { View } from 'react-native';
import { ListChecks } from '@homeup/ui/src/icons';
import { SegmentedControl } from '@homeup/ui';
import { type ChecklistSortMode } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useSaveSettings } from '@/lib/use-save-settings';
import { SettingsInset, SettingsLabel, SettingsPanel, SettingsSwitchRow } from './settings-panel';


export function ChecklistsSettings() {
  const { userSettings } = useDataCache();
  const { save } = useSaveSettings();

  const completedToBottom = userSettings?.checklists_completed_to_bottom ?? true;
  const collapseCompleted = userSettings?.checklists_collapse_completed ?? false;
  const defaultSort = (userSettings?.checklists_default_sort as ChecklistSortMode | null) ?? 'manual';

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
      <View className="gap-1.5">
        <SettingsLabel>Default sort</SettingsLabel>
        <SegmentedControl
          accessibilityLabel="Default sort"
          options={CHECKLIST_SORT_OPTIONS}
          value={defaultSort}
          onChange={changeDefaultSort}
        />
      </View>
    </SettingsPanel>
  );
}
