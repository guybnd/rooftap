'use client';

// Cook mode's timers for the step on show (mockup 4A): start a timer, or a
// running one's countdown with pause and stop. It reads the shared one-second
// clock itself (core useSharedCookClock), so only these chips redraw each
// second, not the cook mode page around them.
import { Pause, Play, X } from "@/components/ui/icons";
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
import { cn } from '@/lib/utils';
import { askTimerNotificationPermission } from './cook-alarms';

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
    <div className="flex flex-col items-start gap-2">
      {timerStates.map((t) => {
        const r = t.running;
        const timerId = r?.timer.id;
        if (!r) {
          return (
            <button
              key={t.index}
              type="button"
              onClick={() => {
                askTimerNotificationPermission();
                cooks.start(recipeId, { step, index: t.index });
              }}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-primary/15 px-4 text-sm font-semibold text-primary hover:bg-primary/25"
            >
              Start {formatTimerDuration(t.seconds)} timer
              {t.label && t.label !== 'Timer' ? <span className="font-normal">· {t.label}</span> : null}
            </button>
          );
        }
        return (
          <div key={t.index} className="flex items-center gap-2">
            <span
              className={cn(
                'inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold',
                r.state === 'done' ? 'bg-destructive/15 text-destructive' : 'bg-primary/15 text-primary',
              )}
            >
              <span className="font-mono tabular-nums">{r.state === 'done' ? 'Done' : formatCountdown(r.remainingMs)}</span>
              {t.label}
            </span>
            {cook && timerId && r.state !== 'done' && (
              <button
                type="button"
                onClick={() =>
                  r.state === 'paused' ? cooks.resume(cook.session.id, timerId) : cooks.pause(cook.session.id, timerId)
                }
                aria-label={r.state === 'paused' ? 'Resume timer' : 'Pause timer'}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
              >
                {r.state === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
            )}
            {cook && timerId && (
              <button
                type="button"
                onClick={() => cooks.stopTimer(cook.session.id, timerId)}
                aria-label={r.state === 'done' ? 'Dismiss timer' : 'Stop timer'}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
