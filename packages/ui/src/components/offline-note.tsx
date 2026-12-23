// The quiet line that says what the missing connection means right here. It
// shows itself only while the server can't be reached, so a screen just places
// it. Every wording, and what each one follows, lives in core offline-copy.ts. Web twin: apps/web
// components/ui/offline-note.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { useOfflineNote, type OfflineNoteAbout } from '@homeup/core';
import { WifiOff } from '../icons';
import { cn } from '../lib/cn';
import { Text } from './text';

export function OfflineNote({ about = 'page', className }: { about?: OfflineNoteAbout; className?: string }) {
  const note = useOfflineNote(about);
  if (!note) return null;
  return (
    <View className={cn('flex-row items-center gap-1 pr-0.5', className)} accessibilityLiveRegion="polite">
      <WifiOff size={12} className="shrink-0 text-muted-foreground" />
      <Text className="shrink text-xs text-muted-foreground">{note}</Text>
    </View>
  );
}
