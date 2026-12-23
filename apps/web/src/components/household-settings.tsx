"use client";

import { useDataCache } from "@/lib/data-cache";
import { useSettingsApp } from "@/lib/use-save-settings";
import { Input } from "@/components/ui/input";
import { FormSection, FieldRow } from "@/components/ui/item-form-sheet";
import { SavingHint, SettingsInset, SettingsPanel, SettingsSwitchRow } from "@/components/settings-panel";
import { BellRing } from "@/components/ui/icons";
import { DEFAULT_UPCOMING_WINDOW_DAYS, useDaysSetting, useModules, useUserSetting } from "@homeup/core";

const DEFAULT_LEAD_DAYS = 14;

/**
 * FLUX-65: Household default reminder lead time — how many days before a
 * warranty/task due date a reminder should surface by default. Stored per-user
 * in user_settings.reminder_lead_days. Also the Tasks screen's Upcoming window
 * (user_settings.tasks_upcoming_days).
 */
export function HouseholdSettings() {
  const { userSettings } = useDataCache();
  const lead = useDaysSetting(userSettings, "reminder_lead_days", { fallback: DEFAULT_LEAD_DAYS, min: 0 });
  const upcoming = useDaysSetting(userSettings, "tasks_upcoming_days", { fallback: DEFAULT_UPCOMING_WINDOW_DAYS, min: 1 });
  const canStartPrivate = useModules().server("tasks.default-private");
  const [startPrivate, setStartPrivate] = useUserSetting(
    "tasks_default_private",
    userSettings?.tasks_default_private,
    useSettingsApp(),
  );

  return (
    <SettingsPanel icon={BellRing} title="Task defaults">
      <FormSection>
        <FieldRow
          label="Reminder lead time"
          htmlFor="reminder-lead-days"
          hint="How far ahead task and document-expiry reminders are set by default"
        >
          <DaysInput id="reminder-lead-days" value={lead.days} onChange={lead.changeDays} min={0} />
        </FieldRow>
        <FieldRow
          label="Upcoming window"
          htmlFor="upcoming-days"
          hint="How far ahead Home's Upcoming view looks. On Tasks, anything later sits under Later."
        >
          <DaysInput id="upcoming-days" value={upcoming.days} onChange={upcoming.changeDays} min={1} />
        </FieldRow>
      </FormSection>
      {canStartPrivate && (
        <SettingsInset>
          <SettingsSwitchRow
          title="New to-dos are Just me"
          description="Only you see a new to-do until you share it. You can still pick people when you add one."
          checked={!!startPrivate}
          onChange={setStartPrivate}
          />
        </SettingsInset>
      )}
      <SavingHint show={lead.saving || upcoming.saving} />
    </SettingsPanel>
  );
}

function DaysInput({
  id,
  value,
  onChange,
  min,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  min: number;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        min={min}
        className="h-9 w-24 tabular-nums"
      />
      <span className="text-sm text-muted-foreground">days</span>
    </div>
  );
}
