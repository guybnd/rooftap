// The morning summary push: on by default, at the person's own time
// (supabase/functions/notify-morning-summary). Saved to user_settings; the
// rules and defaults are core's morning-summary.ts.
import * as React from 'react';
import { View } from 'react-native';
import { Sun } from '@homeup/ui/src/icons';
import { Text, TimePicker } from '@homeup/ui';
import { MORNING_SUMMARY_TIMES, morningSummaryColumns, morningSummaryPrefs, useModules, type MorningSummaryPrefs } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useSaveSettings } from '@/lib/use-save-settings';
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from './settings-panel';

export function MorningSummarySettings() {
  const { userSettings } = useDataCache();
  const { save, failed } = useSaveSettings();
  const modules = useModules();
  const saved = morningSummaryPrefs(userSettings);
  const [prefs, setPrefs] = React.useState<MorningSummaryPrefs>(saved);
  const savedKey = `${saved.on}|${saved.at}|${saved.quiet}|${saved.ai}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- savedKey stands for `saved`
  React.useEffect(() => setPrefs(saved), [savedKey, failed]);
  if (!modules.server('notify.morning-summary')) return null;

  const change = (patch: Partial<MorningSummaryPrefs>) => {
    setPrefs((p) => ({ ...p, ...patch }));
    void save(morningSummaryColumns(patch));
  };
  // The time wheel fires on every step: save once it settles.
  const changeTime = (at: string) => {
    setPrefs((p) => ({ ...p, at: at.slice(0, 5) }));
    void save(morningSummaryColumns({ at }), 700);
  };

  return (
    <SettingsPanel icon={Sun} title="Morning summary" description="What is on today: to-dos, events, bins, dinner and the weather.">
      <SettingsInset>
        <SettingsSwitchRow title="Every morning" checked={prefs.on} onChange={(on) => change({ on })} />
        {prefs.on ? (
          <>
            <View className="gap-2 px-3.5 py-3">
              <Text className="text-sm font-medium text-foreground">Time</Text>
              <TimePicker value={prefs.at} onChange={changeTime} presets={MORNING_SUMMARY_TIMES} />
            </View>
            <SettingsSwitchRow
              title="On quiet days"
              description="A short one when nothing is due."
              checked={prefs.quiet}
              onChange={(quiet) => change({ quiet })}
            />
            {modules.enabled.has('assistant') ? (
              <SettingsSwitchRow
                title="Written by the Assistant"
                description="A few sentences instead of a list. Comes with Plus. Without it you get the list."
                checked={prefs.ai}
                onChange={(ai) => change({ ai })}
              />
            ) : null}
          </>
        ) : null}
      </SettingsInset>
    </SettingsPanel>
  );
}
