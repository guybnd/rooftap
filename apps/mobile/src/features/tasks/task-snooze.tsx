// A to-do's snooze bits the row's swipe undercard uses: the shared presets and
// the custom date picker. Hold used to open a quick menu here (TaskQuickMenu);
// since HOUP-741 hold opens the one to-do sheet (household-task-modal.tsx),
// which has its own Snooze row.
import * as React from 'react';
import { MonthDatePicker } from '@homeup/ui';
import { addDaysISO, TASK_SNOOZE_PRESETS, toISODate, todayISO, type TaskSnooze } from '@homeup/core';

export type SnoozeDuration = TaskSnooze;

export const SNOOZE_PRESETS: readonly { dur: SnoozeDuration; label: string }[] = TASK_SNOOZE_PRESETS;

/** Custom snooze date: a month grid, seeded on tomorrow; one tap snoozes until that day. */
export function SnoozeDatePicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (dur: SnoozeDuration) => void;
}) {
  const [y, m, d] = addDaysISO(todayISO(), 1).split('-').map(Number);
  return (
    <MonthDatePicker
      open={open}
      title="Snooze until"
      min={addDaysISO(todayISO(), 1)}
      initialDate={new Date(y, m - 1, d)}
      onClose={onClose}
      onSelect={(date) => {
        onClose();
        onPick(toISODate(date) as SnoozeDuration);
      }}
    />
  );
}
