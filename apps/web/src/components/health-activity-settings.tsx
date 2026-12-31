'use client';

// Health's Activity for this person: whether Health shows their workouts, and their weekly goal.
// Phone twin: apps/mobile/src/features/settings/panels/health-activity-settings.tsx.
import { useActivitySettings } from '@homeup/core';
import { Dumbbell } from '@/components/ui/icons';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useDataCache } from '@/lib/data-cache';
import { SettingsInset, SettingsLabel, SettingsPanel, SettingsSwitchRow } from '@/components/settings-panel';

export function HealthActivitySettings() {
  const { userSettings } = useDataCache();
  const s = useActivitySettings(userSettings);
  return (
    <SettingsPanel icon={Dumbbell} title="Activity" description="Your workouts, next to your checks. Only you see them.">
      {s.note ? (
        <p className="text-xs text-muted-foreground">{s.note}</p>
      ) : (
        <SettingsInset>
          <SettingsSwitchRow title="Show Activity in Health" checked={s.on} onChange={s.setOn} />
        </SettingsInset>
      )}
      {s.server && s.on && (
        <>
          <SettingsLabel>Workouts a week, as a goal on Home</SettingsLabel>
          <SegmentedControl options={s.goals} value={s.goal} onChange={s.setGoal} ariaLabel="Workouts a week" />
        </>
      )}
    </SettingsPanel>
  );
}
