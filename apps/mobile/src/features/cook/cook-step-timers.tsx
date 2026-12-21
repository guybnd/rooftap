// Cook mode's timers for the step on show (mockup 4A): start a timer, or a
// running one's countdown with pause and stop. It reads the shared one-second
// clock itself (core useSharedCookClock), so only these chips redraw each
// second, not the cook mode screen around them.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Pause, Play, X } from '@homeup/ui/src/icons';
import { Text, cn, haptics } from '@homeup/ui';
import {
  formatCountdown,
  formatTimerDuration,
  stepTimerStates,
  cookHasRunningTimer,
  useSharedCookClock,
  type RecipeStep,
  type RunningCook,
  type UseCooks,
} from '@homeup/core';
import { askTimerNotificationPermission } from './cook-alarms';

const TABULAR = { fontVariant: ['tabular-nums' as const] };

export function CookStepTimers({
  cook,
  cooks,
  recipeId,
  step: current,
  stepIndex: step,
}: {
  cook: RunningCook | null;
  cooks: UseCooks;
  recipeId: string;
  step: RecipeStep;
  stepIndex: number;
}) {
  const now = useSharedCookClock((at) => cookHasRunningTimer(cook?.session, at));
  const timerStates = stepTimerStates(cook?.session ?? null, current, step, now);
  if (timerStates.length === 0) return null;
  return (
    <View className="items-start gap-2">
      {timerStates.map((t) => {
        const r = t.running;
        const timerId = r?.timer.id;
        if (!r) {
          return (
            <Pressable
              key={t.index}
              accessibilityRole="button"
              onPress={() => {
                haptics.commit();
                askTimerNotificationPermission();
                cooks.start(recipeId, { step, index: t.index });
              }}
              className="h-11 flex-row items-center gap-2 rounded-full bg-primary/15 px-4"
            >
              <Text className="text-sm font-semibold text-primary">
                Start {formatTimerDuration(t.seconds)} timer
                {t.label && t.label !== 'Timer' ? <Text className="text-sm text-primary"> · {t.label}</Text> : null}
              </Text>
            </Pressable>
          );
        }
        const done = r.state === 'done';
        return (
          <View key={t.index} className="flex-row items-center gap-2">
            <View className={cn('h-11 flex-row items-center gap-2 rounded-full px-4', done ? 'bg-destructive/15' : 'bg-primary/15')}>
              <Text className={cn('font-mono text-sm font-semibold', done ? 'text-destructive' : 'text-primary')} style={TABULAR}>
                {done ? 'Done' : formatCountdown(r.remainingMs)}
              </Text>
              <Text className={cn('text-sm font-semibold', done ? 'text-destructive' : 'text-primary')}>{t.label}</Text>
            </View>
            {cook && timerId && !done && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={r.state === 'paused' ? 'Resume timer' : 'Pause timer'}
                onPress={() => {
                  haptics.tick();
                  if (r.state === 'paused') cooks.resume(cook.session.id, timerId);
                  else cooks.pause(cook.session.id, timerId);
                }}
                className="h-11 w-11 items-center justify-center rounded-full"
              >
                {r.state === 'paused' ? (
                  <Play size={16} className="text-muted-foreground" />
                ) : (
                  <Pause size={16} className="text-muted-foreground" />
                )}
              </Pressable>
            )}
            {cook && timerId && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={done ? 'Dismiss timer' : 'Stop timer'}
                onPress={() => {
                  haptics.remove();
                  cooks.stopTimer(cook.session.id, timerId);
                }}
                className="h-11 w-11 items-center justify-center rounded-full"
              >
                <X size={16} className="text-muted-foreground" />
              </Pressable>
            )}
          </View>
        );
      })}
    </View>
  );
}
