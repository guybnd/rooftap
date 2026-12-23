"use client";

import { MORNING_SUMMARY_TIMES, useModules, useMorningSummary } from "@homeup/core";
// The morning summary push: on by default, at the person's own time
// (supabase/functions/notify-morning-summary). Saved to user_settings; the
// rules and defaults are core's morning-summary.ts.
import { Sun } from "@/components/ui/icons";
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";
import { TimePicker } from "@/components/time-picker";
import { useDataCache } from "@/lib/data-cache";

export function MorningSummarySettings() {
  const { userSettings } = useDataCache();
  const modules = useModules();
  const { supported, prefs, change, changeTime } = useMorningSummary(userSettings);
  if (!supported) return null;

  return (
    <SettingsPanel icon={Sun} title="Morning summary" description="What is on today: to-dos, events, bins, dinner and the weather.">
      <SettingsInset>
        <SettingsSwitchRow title="Every morning" checked={prefs.on} onChange={(on) => change({ on })} />
        {prefs.on && (
          <>
            <div className="flex flex-col gap-2 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Time</p>
              </div>
              <TimePicker value={prefs.at} onChange={changeTime} presets={MORNING_SUMMARY_TIMES} className="max-w-xs" />
            </div>
            <SettingsSwitchRow
              title="On quiet days"
              description="A short one when nothing is due."
              checked={prefs.quiet}
              onChange={(quiet) => change({ quiet })}
            />
            {modules.enabled.has("assistant") && (
              <SettingsSwitchRow
                title="Written by the Assistant"
                description="A few sentences instead of a list. Comes with Plus. Without it you get the list."
                checked={prefs.ai}
                onChange={(ai) => change({ ai })}
              />
            )}
          </>
        )}
      </SettingsInset>
    </SettingsPanel>
  );
}
