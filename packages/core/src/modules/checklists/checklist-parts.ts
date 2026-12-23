// What the web and phone screens of Checklists share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import { todayISO, daysBetweenISO, dueDayLabel } from '../../date-utils';
import { displayLocale } from '../../locale';
import { type ChecklistSortMode, CHECKLIST_SORT_MODES, CHECKLIST_SORT_LABELS } from './checklist-view';

export type ScheduledTone = 'danger' | 'warning' | 'muted';

/**
 * H6: a scheduled date as a relative label, the same grammar as a task's due
 * date: "3d overdue", Today, Tomorrow, a weekday inside the coming week, then
 * a short date. Never raw ISO. `long` (a property row with room) spells the
 * weekday out and adds the weekday to a further date.
 */
export function scheduledDateMeta(
  dateISO: string,
  { long = false, today = todayISO() }: { long?: boolean; today?: string } = {}
): { label: string; tone: ScheduledTone } {
  const diff = daysBetweenISO(today, dateISO);
  const tone: ScheduledTone = diff < 0 ? 'danger' : diff <= 1 ? 'warning' : 'muted';
  // Short form is core's dueDayLabel, the task rows' grammar; the long form
  // only spells out a date that is two or more days away.
  if (!long || diff <= 1) return { label: dueDayLabel(dateISO, today), tone };
  const date = new Date(`${dateISO}T00:00:00`);
  const label =
    diff < 7
      ? date.toLocaleDateString(displayLocale(), { weekday: 'long' })
      : date.toLocaleDateString(displayLocale(), { weekday: 'short', month: 'short', day: 'numeric' });
  return { label, tone };
}

export const SCHEDULED_TONE_CLASS: Record<ScheduledTone, string> = {
  danger: 'text-destructive',
  warning: 'text-warning',
  muted: 'text-muted-foreground',
};

// A local draft row inside the editor. `existingId` is the store row id when the
// item already exists (so save can patch/soft-delete it); null for a fresh item.
export interface TemplateDraftItem {
  key: string;
  existingId: string | null;
  label: string;
  costDollars: string;
}

export interface ChecklistItemListViewPrefs {
  sortMode: ChecklistSortMode;
  completedToBottom: boolean;
  collapsed: boolean;
  setCollapsed: (on: boolean) => void;
}

// Four short labels fit one row at phone width (F): "Recently checked" is
// the only long one, so it reads "Recent" here.
export const CHECKLIST_SORT_OPTIONS = CHECKLIST_SORT_MODES.map((mode) => ({
  value: mode,
  label: mode === 'recent' ? 'Recent' : CHECKLIST_SORT_LABELS[mode],
}));
