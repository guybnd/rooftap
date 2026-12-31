// "Finished cooking" (HOUP-1228): the meal that is ready, and a switch to add
// your serving to the phone's health store. Mounted once, over every screen
// that has a Finish button. Logic: core use-cooked-meal.ts. No web twin: a
// browser has no health store.
import * as React from 'react';
import { View } from 'react-native';
import { useActivityOn, useCookedMeal, useModules } from '@homeup/core';
import { BottomSheet, Button, LeadingTile, Text } from '@homeup/ui';
import { Check, Smartphone } from '@homeup/ui/src/icons';
import { SettingsSwitchRow } from '@/features/settings/panels/settings-panel';
import { useDataCache } from '@/lib/data-cache';
import { phoneHealth } from '@/lib/device/phone-health';

export function CookedMealSheet() {
  const { userSettings } = useDataCache();
  const modules = useModules();
  const on = useActivityOn(userSettings) && modules.feature('recipes.health-meals');
  const meal = useCookedMeal(phoneHealth, on);
  return (
    <BottomSheet open={meal.open} onOpenChange={(next) => !next && meal.close()} className="pb-2">
      <View className="gap-3 px-4 pt-2">
        <View className="gap-1">
          <Text className="font-heading text-base font-semibold text-foreground">{meal.title}</Text>
          <Text className="text-body text-muted-foreground">{meal.line}</Text>
        </View>
        <View className="border-b border-border">
          <SettingsSwitchRow leading={<LeadingTile hue="teal" Icon={Smartphone} size="md" />} title={meal.label} checked={meal.add} onChange={meal.setAdd} />
        </View>
        <Button onPress={meal.done} className="h-12 rounded-xl">
          <Check size={16} className="text-primary-foreground" />
          <Text className="text-sm font-semibold text-primary-foreground">Done</Text>
        </Button>
      </View>
    </BottomSheet>
  );
}
