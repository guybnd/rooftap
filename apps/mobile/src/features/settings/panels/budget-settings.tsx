// HOUP-84: native port of apps/web's budget-settings.tsx — weekly rent
// budget range (min/max), debounce-saved to user_settings.rent_min/rent_max.
// No native consumer of these columns exists yet (Home Search is still a
// Phase 2 placeholder, see apps/mobile/src/app/(tabs)/homesearch/index.tsx), but
// persisting them here already unblocks that screen's apartment-card
// color-coding once it ships — settings and its downstream consumer commonly
// land as separate tickets on native, unlike web where one page owns both.
import * as React from 'react';
import { View } from 'react-native';
import { Banknote } from '@homeup/ui/src/icons';
import { Text, FieldRow, FormSection, Input } from '@homeup/ui';
import { householdCurrency, parseWholeDollarsInput } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { useSaveSettings } from '@/lib/use-save-settings';
import { SavingHint, SettingsPanel } from './settings-panel';

export function BudgetSettings() {
  const { userSettings, group } = useDataCache();
  const { save: saveSettings, saving, failed } = useSaveSettings();
  const currencyCode = householdCurrency(group);
  const [min, setMin] = React.useState('');
  const [max, setMax] = React.useState('');

  React.useEffect(() => {
    setMin(userSettings?.rent_min?.toString() ?? '');
    setMax(userSettings?.rent_max?.toString() ?? '');
  }, [userSettings, failed]);

  const save = (rentMin: string, rentMax: string) =>
    void saveSettings({ rent_min: parseWholeDollarsInput(rentMin), rent_max: parseWholeDollarsInput(rentMax) }, 800);

  const handleMinChange = (val: string) => {
    setMin(val);
    save(val, max);
  };

  const handleMaxChange = (val: string) => {
    setMax(val);
    save(min, val);
  };

  return (
    <SettingsPanel
      icon={Banknote}
      title="Rent budget"
      description="Listings are tinted by where their weekly rent sits in this range."
    >
      <FormSection>
        <FieldRow label="Weekly rent" hint={`In ${currencyCode} per week`}>
          <View className="flex-row items-center gap-2">
            <Input
              keyboardType="number-pad"
              placeholder="Min"
              accessibilityLabel="Minimum weekly rent"
              value={min}
              onChangeText={handleMinChange}
              className="h-9 min-w-0 flex-1 tabular-nums"
            />
            <Text className="text-sm text-muted-foreground">to</Text>
            <Input
              keyboardType="number-pad"
              placeholder="Max"
              accessibilityLabel="Maximum weekly rent"
              value={max}
              onChangeText={handleMaxChange}
              className="h-9 min-w-0 flex-1 tabular-nums"
            />
          </View>
        </FieldRow>
      </FormSection>
      <SavingHint show={saving} />
    </SettingsPanel>
  );
}
