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
import { LoadFailed } from './load-failed';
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

/** A detail screen that waits for its data. `failed`: the server answers, but this read did not work, so it offers Try again. */
export function LoadingPage({ failed }: { failed?: { message: string; onRetry: () => void } | null }) {
  const nothingSaved = useNothingSaved();
  if (nothingSaved) return <NotSavedPage />;
  if (failed)
    return (
      <ScreenBackground className="justify-center p-6">
        <LoadFailed message={failed.message} onRetry={failed.onRetry} />
      </ScreenBackground>
    );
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
