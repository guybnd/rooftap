// HOUP-84: native port of apps/web's appointment-settings.tsx — default
// viewing duration (minutes), debounce-saved to
// user_settings.appointment_duration_minutes. This is the same column the
// native Appointments screen (HOUP-81, apps/mobile/src/app/appointments)
// already reads via useDataCache().userSettings — no new plumbing needed
// for that screen to pick up an edit made here.
import * as React from 'react';
import { View } from 'react-native';
import { Clock } from '@homeup/ui/src/icons';
import { Text, FieldRow, FormSection, Input } from '@homeup/ui';
import { useDataCache } from '@/lib/data-cache';
import { useSaveSettings } from '@/lib/use-save-settings';
import { SavingHint, SettingsPanel } from './settings-panel';

export function AppointmentSettings() {
  const { userSettings } = useDataCache();
  const { save, cancel, saving, failed } = useSaveSettings();
  const [duration, setDuration] = React.useState('20');

  React.useEffect(() => {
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
        <FieldRow label="Viewing length" hint="Used to time travel between viewings and check an itinerary fits the day">
          <View className="flex-row items-center gap-2">
            <Input
              keyboardType="number-pad"
              placeholder="20"
              value={duration}
              onChangeText={handleChange}
              accessibilityLabel="Viewing length in minutes"
              className="h-9 w-24 tabular-nums"
            />
            <Text className="text-sm text-muted-foreground">min</Text>
          </View>
        </FieldRow>
      </FormSection>
      <SavingHint show={saving} />
    </SettingsPanel>
  );
}
