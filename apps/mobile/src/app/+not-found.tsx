// An address with no screen behind it (an old or mistyped link). Without this
// file Expo Router shows its own page, in its own colours. Web twin:
// apps/web/src/app/not-found.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { NOT_FOUND } from '@homeup/core';
import { Button, ScreenBackground, Text } from '@homeup/ui';
import { RooftapTile } from '@/components/brand/rooftap-mark';

export default function NotFound() {
  const router = useRouter();
  return (
    <ScreenBackground>
      <View className="flex-1 items-center justify-center gap-6 px-8">
        <RooftapTile size="xl" />
        <View className="items-center gap-1.5">
          <Text className="text-center font-heading text-title font-semibold text-foreground">{NOT_FOUND.title}</Text>
          <Text className="max-w-xs text-center text-body text-muted-foreground">{NOT_FOUND.body}</Text>
        </View>
        <Button size="lg" className="h-11 px-4" onPress={() => router.replace(NOT_FOUND.href)}>
          <Text className="text-body font-medium text-primary-foreground">{NOT_FOUND.action}</Text>
        </Button>
      </View>
    </ScreenBackground>
  );
}
