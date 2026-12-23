// Hearth (H2/H6, no emoji in chrome): the checklist type glyphs and date
// labels every Checklists screen shares (list, detail, new, templates). The
// type glyph is chrome, so it is a Lucide icon, never core's typeMeta emoji;
// apps/mobile/src/features/checklists/checklist-ui.tsx maps the same icons.
import { ListTodo, Repeat, ShoppingCart, type IconComponent } from "@/components/ui/icons";
import { type ChecklistType } from '@homeup/core';
import { cn } from '@/lib/utils';

const TYPE_ICON: Record<ChecklistType, IconComponent> = {
  plain: ListTodo,
  repeating: Repeat,
  shopping: ShoppingCart,
};

export function checklistTypeIcon(type: ChecklistType | null | undefined): IconComponent {
  return (type && TYPE_ICON[type]) || ListTodo;
}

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
