// The quiet "you're offline" mark beside a page's buttons.
import * as React from 'react';
import { View } from 'react-native';
import { WifiOff } from '../icons';
import { Text } from './text';

export function OfflineHint({ label = 'Offline' }: { label?: string }) {
  return (
    <View className="flex-row items-center gap-1 pr-0.5">
      <WifiOff size={12} className="shrink-0 text-muted-foreground" />
      <Text className="text-xs text-muted-foreground">{label}</Text>
    </View>
  );
}
