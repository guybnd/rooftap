// Health's Activity for this person: whether Health shows their workouts, and their weekly goal.
// Web twin: apps/web/src/components/health-activity-settings.tsx.
import * as React from 'react';
import { useActivitySettings } from '@homeup/core';
import { SegmentedControl, Text } from '@homeup/ui';
import { Dumbbell } from '@homeup/ui/src/icons';
import { useDataCache } from '@/lib/data-cache';
import { PhoneHealthSettings } from './phone-health-settings';
import { SettingsInset, SettingsLabel, SettingsPanel, SettingsSwitchRow } from './settings-panel';

export function HealthActivitySettings() {
  const { userSettings } = useDataCache();
  const s = useActivitySettings(userSettings);
  return (
    <>
    <SettingsPanel icon={Dumbbell} title="Activity" description="Your workouts, next to your checks. Only you see them.">
      {s.note ? (
        <Text className="px-1 text-caption text-muted-foreground">{s.note}</Text>
      ) : (
        <SettingsInset>
          <SettingsSwitchRow title="Show Activity in Health" checked={s.on} onChange={s.setOn} />
        </SettingsInset>
      )}
      {s.server && s.on && (
        <>
          <SettingsLabel>Workouts a week, as a goal on Home</SettingsLabel>
          <SegmentedControl options={s.goals} value={s.goal} onChange={s.setGoal} accessibilityLabel="Workouts a week" />
        </>
      )}
    </SettingsPanel>
    {s.server && s.on && <PhoneHealthSettings />}
    </>
  );
}
