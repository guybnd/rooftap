"use client";

import { authGateway } from "@homeup/core";
// The morning summary push: on by default, at the person's own time
// (supabase/functions/notify-morning-summary). Saved to user_settings; the
// rules and defaults are core's morning-summary.ts.
import { useEffect, useRef, useState } from "react";
import { Sun } from "lucide-react";
import { MORNING_SUMMARY_TIMES, morningSummaryColumns, morningSummaryPrefs, useModules, type MorningSummaryPrefs } from "@homeup/core";
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";
import { TimePicker } from "@/components/time-picker";
import { OfflineHint } from "@/components/offline-hint";
import { useDataCache } from "@/lib/data-cache";
import { createClient } from "@/lib/supabase/client";

export function MorningSummarySettings() {
  const { userSettings, refresh, isOnline } = useDataCache();
  const modules = useModules();
  const saved = morningSummaryPrefs(userSettings);
  const [prefs, setPrefs] = useState<MorningSummaryPrefs>(saved);
  const savedKey = `${saved.on}|${saved.at}|${saved.quiet}|${saved.ai}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- savedKey stands for `saved`
  useEffect(() => setPrefs(saved), [savedKey]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  if (!modules.server("notify.morning-summary")) return null;

  const save = async (patch: Partial<MorningSummaryPrefs>) => {
    const supabase = createClient();
    const { data: { user } } = await authGateway.getUser(supabase);
    if (!user) return;
    await supabase
      .from("user_settings")
      .upsert({ user_id: user.id, ...morningSummaryColumns(patch), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    await refresh();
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
        {prefs.on && (
          <>
            <div className="flex flex-col gap-2 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Time</p>
                {!isOnline && <OfflineHint />}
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
