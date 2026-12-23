import * as React from 'react';
import { View } from 'react-native';
import { Button } from './button';
import { Text } from './text';

/** A load that failed (offline, timed out): why, and Try again. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View className="flex-row items-center gap-3 rounded-2xl border border-border/60 bg-card px-4 py-3">
      <Text className="min-w-0 flex-1 text-sm text-muted-foreground">{message}</Text>
      <Button variant="outline" className="h-11 px-3.5" onPress={onRetry}>
        <Text className="text-sm font-medium text-foreground">Try again</Text>
      </Button>
    </View>
  );
}
