// Hearth (H2/H6, no emoji in chrome): the checklist type glyphs and date
// labels every native Checklists screen shares (list, detail, new,
// templates). Mirrors apps/web/src/app/checklists/checklist-ui.tsx: the same
// Lucide icons for each type, the same relative-date grammar.
import * as React from 'react';
import { View } from 'react-native';
import { ListTodo, Repeat, ShoppingCart, type IconComponent } from '@homeup/ui/src/icons';
import { type ChecklistType } from '@homeup/core';
import { cn, MeterTrack, useMeterFill } from '@homeup/ui';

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
  const fill = useMeterFill();
  return (
    <MeterTrack
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: done }}
      className={cn('h-[3px] w-[52px] shrink-0 overflow-hidden rounded-full bg-muted', className)}
    >
      <View className="h-full rounded-full bg-success" style={[{ width: `${pct}%` }, fill]} />
    </MeterTrack>
  );
}
