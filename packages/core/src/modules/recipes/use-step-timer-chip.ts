'use client';

// A step's timer chip (mockup 3A) on the web and the phone: what a tap does in
// each state and how it is spoken. The screens draw the pill.
import type { RecipeStep } from '../../types';
import { stepTimerStates, type CookSession, type CookTimerState, type NearestTimer } from './cook';
import { useSharedCookClock } from './cook-ticker';
import { formatTimerDuration } from './steps';
import { cookHasRunningTimer } from './use-cooks';

/** What a step's timer chip shows and calls: idle starts it, running pauses, paused resumes, done is dismissed. */
export interface StepTimerChipProps {
  label: string;
  seconds: number;
  running: NearestTimer | null;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onDismiss: () => void;
}

/** The chip's state, the one thing a tap does in that state, and how it is spoken. */
export function stepTimerChip({ label, seconds, running, onStart, onPause, onResume, onDismiss }: StepTimerChipProps) {
  const state: CookTimerState | 'idle' = running?.state ?? 'idle';
  const action = { idle: onStart, running: onPause, paused: onResume, done: onDismiss }[state];
  const aria = {
    idle: `Start ${label} timer, ${formatTimerDuration(seconds)}`,
    running: `Pause ${label} timer`,
    paused: `Resume ${label} timer`,
    done: `${label} is done, dismiss`,
  }[state];
  return { state, action, aria };
}

export interface LiveStepTimerChipProps {
  label: string;
  seconds: number;
  session: CookSession | null;
  step: RecipeStep;
  stepIndex: number;
  timerIndex: number;
  clockOn: boolean;
  onStart: () => void;
  onPause: (timerId: string | undefined) => void;
  onResume: (timerId: string | undefined) => void;
  onDismiss: (timerId: string | undefined) => void;
}

/**
 * A chip that reads the shared one-second clock itself, on the same tick as
 * the cook card, so only the chip redraws each second, not the page around it.
 */
export function useLiveStepTimerChip({
  label,
  seconds,
  session,
  step,
  stepIndex,
  timerIndex,
  clockOn,
  onStart,
  onPause,
  onResume,
  onDismiss,
}: LiveStepTimerChipProps): StepTimerChipProps {
  const now = useSharedCookClock((at) => clockOn && cookHasRunningTimer(session, at));
  const running = stepTimerStates(session, step, stepIndex, now)[timerIndex]?.running ?? null;
  const timerId = running?.timer.id;
  return {
    label,
    seconds,
    running,
    onStart,
    onPause: () => onPause(timerId),
    onResume: () => onResume(timerId),
    onDismiss: () => onDismiss(timerId),
  };
}
