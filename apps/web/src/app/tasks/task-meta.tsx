'use client';

// A to-do row's small shared bits on the web: due words, priority words and
// the snooze choices. Hold used to open a quick menu from here
// (TaskQuickMenuBody); since HOUP-741 hold opens the one to-do sheet
// (household-task-modal.tsx).
import { DateButton } from '@/components/month-date-picker';
import { TASK_SNOOZE_PRESETS, wasDueLabel, type TaskSnooze } from '@homeup/core';
import { daysBetweenISO, todayISO, addDaysISO } from './moving-tasks';
import { displayLocale } from '@homeup/core';

export type SnoozeDuration = TaskSnooze;

export const SNOOZE_PRESETS: readonly { dur: SnoozeDuration; label: string }[] = TASK_SNOOZE_PRESETS;

// Custom snooze date: a "Pick a date" chip that opens the shared date dialog
// (HOUP-728), starting tomorrow, like the phone's snooze sheet.
export function SnoozeDateInput({ onPick }: { onPick: (dur: SnoozeDuration) => void }) {
  return (
    <DateButton
      value={addDaysISO(todayISO(), 1)}
      onChange={(iso) => iso && onPick(iso as SnoozeDuration)}
      title="Snooze until"
      min={addDaysISO(todayISO(), 1)}
      className="rounded-md border border-border bg-muted px-2 py-1 text-xs font-medium text-foreground hover:bg-accent"
    >
      Pick a date
    </DateButton>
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

