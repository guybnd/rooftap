// The morning summary push: on by default, at the person's own time
// (supabase/functions/notify-morning-summary). Saved to user_settings; the
// rules and defaults are core's morning-summary.ts.
import { authGateway } from "@homeup/core";
import * as React from 'react';
import { View } from 'react-native';
import { Sun } from 'lucide-react-native';
import { Text, TimePicker } from '@homeup/ui';
import { MORNING_SUMMARY_TIMES, morningSummaryColumns, morningSummaryPrefs, useModules, type MorningSummaryPrefs } from '@homeup/core';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { useDataCache } from '@/lib/data-cache';
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from './settings-panel';

export function MorningSummarySettings() {
  const { userSettings, refresh } = useDataCache();
  const modules = useModules();
  const saved = morningSummaryPrefs(userSettings);
  const [prefs, setPrefs] = React.useState<MorningSummaryPrefs>(saved);
  const savedKey = `${saved.on}|${saved.at}|${saved.quiet}|${saved.ai}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- savedKey stands for `saved`
  React.useEffect(() => setPrefs(saved), [savedKey]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  if (!modules.server('notify.morning-summary')) return null;

  const save = async (patch: Partial<MorningSummaryPrefs>) => {
    try {
      const supabase = getCurrentSupabaseClient();
      const {
        data: { user },
      } = await authGateway.getUser(supabase);
      if (!user) return;
      await supabase
        .from('user_settings')
        .upsert({ user_id: user.id, ...morningSummaryColumns(patch), updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      await refresh();
    } catch {
      // Offline: the choice shows now and is saved the next time it changes online.
    }
  };
  const change = (patch: Partial<MorningSummaryPrefs>) => {
    setPrefs((p) => ({ ...p, ...patch }));
    void save(patch);
  };
  // The time wheel fires on every step: save once it settles.
  const changeTime = (at: string) => {
    setPrefs((p) => ({ ...p, at: at.slice(0, 5) }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save({ at }), 700);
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
