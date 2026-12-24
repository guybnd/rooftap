// HOUP-84: native counterpart of apps/web's settings/settings-content.tsx —
// renders a list of zero-prop panel components in sequence. Each panel owns
// its own data (via useDataCache()/Legend stores), matching the web
// contract exactly so the same settings-registry.ts shape works on both
// platforms conceptually (the component refs themselves stay separate per
// HOUP-84 Decision 4 — core can't hold component refs).
import * as React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { EmptyState, OfflineNote } from '@homeup/ui';
import { SlidersHorizontal } from '@homeup/ui/src/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDataCache } from '@/lib/data-cache';
import type { SettingsTabPanels } from './settings-registry';
import { SettingsTabs } from './settings-tabs';
import { SettingsPanels } from './settings-panels';

export interface SettingsContentProps {
  panels: React.ComponentType[];
  /** A module's settings as tabs; when set, `panels` is ignored. */
  tabs?: SettingsTabPanels[];
  emptyLabel?: string;
  gateOnDataCache?: boolean;
}

export function SettingsContent({ panels: listed, tabs, emptyLabel, gateOnDataCache = true }: SettingsContentProps) {
  const insets = useSafeAreaInsets();
  const { loading } = useDataCache();
  const panels = tabs ? tabs.flatMap((t) => t.panels) : listed;

  if (gateOnDataCache && loading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator />
      </View>
    );
  }

  if (panels.length === 0) {
    // §11: the shared EmptyState, not a hand-rolled dashed box (H4).
    return (
      <View className="flex-1 items-center justify-center">
        <EmptyState
          icon={SlidersHorizontal}
          title="Nothing to set yet"
          description={`${emptyLabel ?? 'This section'} has no settings of its own.`}
        />
      </View>
    );
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      className="flex-1"
      contentContainerClassName="gap-6 p-4"
      // The screen header above already sits below the status bar
      // (settings/[key].tsx pads by insets.top), so only a small gap here;
      // adding insets.top again left a dead band under the header.
      contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 24 }}
    >
      <OfflineNote about="settings" />
      {tabs ? (
        <SettingsTabs tabs={tabs} accessibilityLabel={emptyLabel ? `${emptyLabel} settings` : undefined} />
      ) : (
        <SettingsPanels panels={panels} />
      )}
    </ScrollView>
  );
}
