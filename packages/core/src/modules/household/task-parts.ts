// What the web and phone screens of to-dos share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { TaskRepeatFields } from './repeat-editor';

export type TaskPriority = 'low' | 'medium' | 'high';

export const TASK_PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Normal' },
  { value: 'high', label: 'High' },
];

export interface TaskDraft {
  title: string;
  dueDate: string;
  dueTime: string;
  priority: TaskPriority;
  /** Who it is for, first picked first; [] = anyone. */
  assignees: string[];
  /** "Just me": only you can see it (assignees is then just you). */
  private: boolean;
  repeat: TaskRepeatFields;
  notes: string;
}

export type TaskGroupBy = 'date' | 'person';

export interface RepeatFieldProps {
  value: TaskRepeatFields;
  dueDate: string | null;
  /** False on a server without calendar rules: the old day-count list, no Custom. */
  rules: boolean;
  onChange: (value: TaskRepeatFields) => void;
  /**
   * The item sheet's Repeat row: the choices show as chips at once (the row
   * itself is the trigger and already states the value), then the Custom
   * builder and the "Next:" line.
   */
  inline?: boolean;
}

export const TASK_PRIORITY_LABEL: Record<string, string> = { low: 'Low', medium: 'Med', high: 'High' };

export type RowExitPhase = 'idle' | 'done-settling' | 'collapsing' | 'snoozing';

// Hearth §3/§6: priority is a tinted meta word, never a filled pill. Reused
// by both the row meta line and the hold-menu preview (`previewContent`).
export const TASK_PRIORITY_CLASS: Record<string, string> = {
  low: 'text-muted-foreground',
  medium: 'text-warning',
  high: 'text-destructive',
};
