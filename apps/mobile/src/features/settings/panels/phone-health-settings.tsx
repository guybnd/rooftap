// Settings > Health > Health data: what Rooftap reads from the phone's health
// store, when it last did, and the way out. Logic: core use-phone-health.ts.
// Only on a phone that has such a store, so there is no web twin.
import * as React from 'react';
import { View } from 'react-native';
import { useModules, usePhoneHealthSettings } from '@homeup/core';
import { Button, LeadingTile, Text } from '@homeup/ui';
import { Dumbbell, Footprints, HeartPulse, Moon, RefreshCw, Utensils } from '@homeup/ui/src/icons';
import { useDataCache } from '@/lib/data-cache';
import { phoneHealth } from '@/lib/device/phone-health';
import { SettingsInset, SettingsPanel, SettingsSwitchRow } from './settings-panel';

const ICONS = { workouts: Dumbbell, steps: Footprints, sleep: Moon };

export function PhoneHealthSettings() {
  const { group, currentUserId } = useDataCache();
  const modules = useModules();
  const s = usePhoneHealthSettings({ phone: modules.server('health.phone') ? phoneHealth : null, groupId: group?.id, currentUserId, meals: modules.feature('recipes.health-meals') });
  if (!s) return null;
  const ask = s.missing ?? s.access;
  return (
    <SettingsPanel icon={HeartPulse} title={s.title} description={s.description}>
      {!s.missing && (
        <SettingsInset>
          {s.rows.map((r) => (
            <SettingsSwitchRow key={r.id} leading={<LeadingTile hue={r.hue} Icon={ICONS[r.id]} size="md" />} title={r.label} checked={r.checked} onChange={r.onChange} disabled={s.busy} />
          ))}
          {s.meals && <SettingsSwitchRow leading={<LeadingTile hue="sun" Icon={Utensils} size="md" />} title={s.meals.label} checked={s.meals.checked} onChange={s.meals.onChange} disabled={s.busy} />}
        </SettingsInset>
      )}
      {ask && (
        <View className="gap-2">
          <Text className="px-1 text-body text-muted-foreground">{ask.note}</Text>
          <Button variant="outline" size="sm" className="self-start" onPress={ask.open}>
            {ask.label}
          </Button>
        </View>
      )}
      {!!s.last && <Text className="px-1 text-body text-muted-foreground">{s.last}</Text>}
      {(s.update || s.disconnect) && (
        <View className="flex-row gap-3">
          {s.update && (
            <Button variant="outline" className="h-11 flex-1" onPress={s.update} disabled={s.busy}>
              <RefreshCw size={16} className="text-foreground" />
              <Text className="text-sm font-medium text-foreground">Update now</Text>
            </Button>
          )}
          {s.disconnect && (
            <Button variant="ghost" className="h-11 flex-1 bg-muted" onPress={s.disconnect} disabled={s.busy}>
              Disconnect
            </Button>
          )}
        </View>
      )}
    </SettingsPanel>
  );
}
