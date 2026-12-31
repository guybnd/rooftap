// A short number field at the end of a sheet's row, with its unit after it:
// "30 min", "5.2 km", "46 g". Web twin: apps/web components/ui/unit-field.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Text } from './text';

export function UnitField({ unit, children }: { unit: string; children: React.ReactNode }) {
  return (
    <View className="flex-row items-center gap-2">
      <View className="w-20">{children}</View>
      <Text className="min-w-7 text-sm text-muted-foreground">{unit}</Text>
    </View>
  );
}
