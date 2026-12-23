"use client";

import { useState, useEffect } from "react";
import { useDataCache } from "@/lib/data-cache";
import { useSaveSettings } from "@/lib/use-save-settings";
import { Input } from "@/components/ui/input";
import { FormSection, FieldRow } from "@/components/ui/item-form-sheet";
import { SavingHint, SettingsPanel } from "@/components/settings-panel";
import { Clock } from "@/components/ui/icons";

export function AppointmentSettings() {
  const { userSettings } = useDataCache();
  const { save, cancel, saving, failed } = useSaveSettings();
  const [duration, setDuration] = useState("20");

  useEffect(() => {
    setDuration((userSettings?.appointment_duration_minutes ?? 20).toString());
  }, [userSettings, failed]);

  const handleChange = (val: string) => {
    setDuration(val);
    const parsed = parseInt(val, 10);
    if (Number.isNaN(parsed) || parsed < 1 || parsed > 180) cancel();
    else void save({ appointment_duration_minutes: parsed }, 800);
  };

  return (
    <SettingsPanel icon={Clock} title="Appointments">
      <FormSection>
        <FieldRow
          label="Viewing length"
          htmlFor="viewing-duration"
          hint="Used to time travel between viewings and check an itinerary fits the day"
        >
          <div className="flex items-center gap-2">
            <Input
              id="viewing-duration"
              type="number"
              inputMode="numeric"
              placeholder="20"
              value={duration}
              onChange={(e) => handleChange(e.target.value)}
              min={1}
              max={180}
              className="h-9 w-24 tabular-nums"
            />
            <span className="text-sm text-muted-foreground">min</span>
          </div>
        </FieldRow>
      </FormSection>
      <SavingHint show={saving} />
    </SettingsPanel>
  );
}
