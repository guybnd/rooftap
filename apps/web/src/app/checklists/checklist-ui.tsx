// Hearth (H2/H6, no emoji in chrome): the checklist type glyphs and date
// labels every Checklists screen shares (list, detail, new, templates). The
// type glyph is chrome, so it is a Lucide icon, never core's typeMeta emoji;
// apps/mobile/src/features/checklists/checklist-ui.tsx maps the same icons.
import { ListTodo, Repeat, ShoppingCart, type IconComponent } from "@/components/ui/icons";
import { daysBetweenISO, dueDayLabel, todayISO, type ChecklistType } from '@homeup/core';
import { cn } from '@/lib/utils';
import { displayLocale } from '@homeup/core';

const TYPE_ICON: Record<ChecklistType, IconComponent> = {
  plain: ListTodo,
  repeating: Repeat,
  shopping: ShoppingCart,
};

export function checklistTypeIcon(type: ChecklistType | null | undefined): IconComponent {
  return (type && TYPE_ICON[type]) || ListTodo;
}

export type ScheduledTone = 'danger' | 'warning' | 'muted';

/**
 * H6: a scheduled date as a relative label, the same grammar as a task's due
 * date (task-row.tsx dueMeta): "3d overdue", Today, Tomorrow, a weekday inside
 * the coming week, then a short date. Never raw ISO. `long` (a property row
 * with room) spells the weekday out and adds the weekday to a further date.
 */
export function scheduledDateMeta(
  dateISO: string,
  { long = false, today = todayISO() }: { long?: boolean; today?: string } = {},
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

/** H3: progress scoped to the row it measures, ~52px x 3px, never edge to edge. */
export function InlineMeter({ done, total, className }: { done: number; total: number; className?: string }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
  return (
    <span
      role="progressbar"
      aria-valuenow={done}
      aria-valuemin={0}
      aria-valuemax={total}
      className={cn('inline-block h-[3px] w-[52px] shrink-0 overflow-hidden rounded-full bg-muted', className)}
    >
      <span className="block h-full rounded-full bg-success transition-all" style={{ width: `${pct}%` }} />
    </span>
  );
}
