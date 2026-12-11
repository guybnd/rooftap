'use client';

// A to-do row's small shared bits on the web: due words, priority words and
// the snooze choices. Hold used to open a quick menu from here
// (TaskQuickMenuBody); since HOUP-741 hold opens the one to-do sheet
// (household-task-modal.tsx).
import { useState } from 'react';
import { TASK_SNOOZE_PRESETS, wasDueLabel, type TaskSnooze } from '@homeup/core';
import { daysBetweenISO, todayISO, addDaysISO } from './moving-tasks';
import { displayLocale } from '@homeup/core';

export type Priority = 'low' | 'medium' | 'high';

export type MemberProfiles = Record<string, { email: string; name: string | null; avatar: string | null }>;

export type SnoozeDuration = TaskSnooze;

export const SNOOZE_PRESETS: readonly { dur: SnoozeDuration; label: string }[] = TASK_SNOOZE_PRESETS;

// Custom snooze date: a native date input plus a Set button (same shape as the
// groceries SnoozeMenu), so a half-typed date never commits on its own.
export function SnoozeDateInput({ onPick }: { onPick: (dur: SnoozeDuration) => void }) {
  const [date, setDate] = useState('');
  return (
    <div className="flex items-center gap-2">
      <input
        type="date"
        aria-label="Snooze until"
        value={date}
        min={addDaysISO(todayISO(), 1)}
        onChange={(e) => setDate(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        className="min-w-0 flex-1 rounded-md border border-border bg-input px-2 py-1 text-xs text-foreground focus:outline-none focus:border-ring"
      />
      <button
        type="button"
        disabled={!date}
        onClick={(e) => {
          e.stopPropagation();
          onPick(date as SnoozeDuration);
        }}
        className="shrink-0 rounded-md bg-muted px-2.5 py-1 text-xs font-medium text-foreground disabled:opacity-40 disabled:cursor-not-allowed hover:bg-muted/70 transition-colors"
      >
        Set
      </button>
    </div>
  );
}

// Relative due-date hint + colour for a pending task.
export function dueMeta(dueDate: string, held = false): { label: string; className: string } {
  const diff = daysBetweenISO(todayISO(), dueDate);
  // A to-do waiting on someone is not overdue (HOUP-837).
  if (diff < 0 && held) return { label: wasDueLabel(dueDate), className: 'text-muted-foreground' };
  if (diff < 0) return { label: `${Math.abs(diff)}d overdue`, className: 'text-destructive' };
  if (diff === 0) return { label: 'Today', className: 'text-warning' };
  if (diff === 1) return { label: 'Tomorrow', className: 'text-foreground' };
  // H6: a weekday inside the coming week, then a short date; never raw ISO.
  const date = new Date(`${dueDate}T00:00:00`);
  const label =
    diff > 0 && diff < 7
      ? date.toLocaleDateString(displayLocale(), { weekday: 'short' })
      : date.toLocaleDateString(displayLocale(), { month: 'short', day: 'numeric' });
  return { label, className: 'text-muted-foreground' };
}

export const PRIORITY_LABEL: Record<string, string> = { low: 'Low', medium: 'Med', high: 'High' };
