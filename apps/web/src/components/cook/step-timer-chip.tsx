'use client';

// Recipes v2: a step's timer chip (mockup 3A). Chip shape means tappable
// (PC1): an idle chip starts the timer, a running one pauses, a paused one
// resumes, and a finished one is dismissed. Accent tint, since a tap acts.

import { Pause, Play, Timer, BellRing } from "@/components/ui/icons";
import { formatCountdown, formatTimerDuration, stepTimerChip, useLiveStepTimerChip, type LiveStepTimerChipProps, type StepTimerChipProps } from '@homeup/core';
import { pillVariants } from '@/components/ui/pill';
import { cn } from '@/lib/utils';

export function StepTimerChip(props: StepTimerChipProps) {
  const { label, seconds, running } = props;
  const { state, action, aria } = stepTimerChip(props);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        action();
      }}
      aria-label={aria}
      className={cn(
        pillVariants({ variant: state === 'done' ? 'destructive' : 'primary' }),
        'relative isolate h-7 gap-1.5 px-2.5 text-xs before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[""]',
      )}
    >
      {state === 'idle' && <Timer className="size-3.5" />}
      {state === 'running' && <Pause className="size-3.5" />}
      {state === 'paused' && <Play className="size-3.5" />}
      {state === 'done' && <BellRing className="size-3.5" />}
      {state === 'idle' ? (
        <>
          {label} · <span className="font-mono">{formatTimerDuration(seconds)}</span>
        </>
      ) : (
        <>
          <span className="font-mono tabular-nums">{state === 'done' ? 'Done' : formatCountdown(running!.remainingMs)}</span>
          {label}
        </>
      )}
    </button>
  );
}

/** The chip on the shared one-second clock (core useLiveStepTimerChip): only it redraws each second. */
export function LiveStepTimerChip(props: LiveStepTimerChipProps) {
  return <StepTimerChip {...useLiveStepTimerChip(props)} />;
}
