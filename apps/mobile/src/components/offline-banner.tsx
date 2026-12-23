// HOUP-138: global offline indicator, mounted once in the root layout. The
// counterpart of apps/web/src/components/offline-indicator.tsx. The phone has
// no sync-outbox count yet, so it only reflects useDataCache().isOnline.
// Hearth §13.13: a small chip at the top, not a band across every screen.
// The app works offline, so it says so quietly. It overlays (absolute, no
// reflow) and ignores touches, so nothing below moves or gets blocked.
// Online, the same place says when the server refused a change (core write-failures.ts).
import { View } from 'react-native';
import { useWriteFailureNotice } from '@homeup/core';
import { Button, Text } from '@homeup/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle, WifiOff } from '@homeup/ui/src/icons';
import { useDataCache } from '@/lib/data-cache';

export function OfflineBanner() {
  const { isOnline } = useDataCache();
  const insets = useSafeAreaInsets();
  const refused = useWriteFailureNotice();
  if (isOnline && !refused) return null;
  if (isOnline && refused) {
    return (
      <View pointerEvents="box-none" className="absolute left-0 right-0 top-0 z-20 items-center px-4" style={{ paddingTop: insets.top + 4 }}>
        <View
          accessibilityLiveRegion="polite"
          className="max-w-full flex-row items-center gap-1.5 rounded-2xl border border-border bg-card py-0.5 pl-3 pr-1 shadow-sm"
        >
          <AlertTriangle size={13} className="text-destructive" />
          <Text className="shrink text-caption font-medium text-foreground">{refused.text}</Text>
          <Button variant="link" size="xs" textClassName="text-primary" onPress={refused.dismiss}>
            Dismiss
          </Button>
        </View>
      </View>
    );
  }

  return (
    <View pointerEvents="none" className="absolute left-0 right-0 top-0 z-20 items-center" style={{ paddingTop: insets.top + 4 }}>
      <View
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        accessibilityLabel="Offline. Changes sync when you are back online."
        className="flex-row items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 shadow-sm"
      >
        <WifiOff size={13} className="text-warning" />
        <Text className="text-caption font-medium text-foreground">Offline</Text>
      </View>
    </View>
  );
}
