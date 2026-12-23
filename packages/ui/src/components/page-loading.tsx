// A whole page that has nothing to draw yet. With a connection that is a wait;
// without one the wait would never end, so the page says it has nothing saved
// here. SkeletonPage (the tab screens) and LoadingPage (the detail screens)
// both show the same words, so no screen decides this for itself.
import * as React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NOT_SAVED_YET, useNothingSaved } from '@homeup/core';
import { WifiOff } from '../icons';
import { cn } from '../lib/cn';
import { EmptyState } from './empty-state';
import { ScreenBackground } from './screen-background';

function NotSaved() {
  return <EmptyState icon={WifiOff} title={NOT_SAVED_YET.title} description={NOT_SAVED_YET.description} accessibilityLiveRegion="polite" />;
}

export function NotSavedPage({ className }: { className?: string }) {
  return (
    <ScreenBackground className={cn('items-center justify-center', className)}>
      <NotSaved />
    </ScreenBackground>
  );
}

/** A detail screen that waits for its data. */
export function LoadingPage() {
  const nothingSaved = useNothingSaved();
  if (nothingSaved) return <NotSavedPage />;
  return (
    <ScreenBackground className="items-center justify-center">
      <ActivityIndicator accessibilityLabel="Loading" />
    </ScreenBackground>
  );
}

/** One card or settings panel that waits for its data, on a page that already has its own ground. */
export function LoadingPanel() {
  const nothingSaved = useNothingSaved();
  return <View className="items-center justify-center py-10">{nothingSaved ? <NotSaved /> : <ActivityIndicator accessibilityLabel="Loading" />}</View>;
}
