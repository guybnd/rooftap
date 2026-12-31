'use client';

// One workout in Health's Activity list: what it was, when and how far, and
// how long. Phone twin: apps/mobile/src/features/health/workout-row.tsx.
import { workoutKind, workoutRowView, type HealthWorkout, type RowMenu } from '@homeup/core';
import { LeadingTile } from '@/components/ui/leading-tile';
import { ListItem, ListItemContent, ListItemLeading, ListItemTitle, ListItemTrailing } from '@/components/ui/list-item';
import { useRowContextMenu } from '@/components/ui/row-context-menu';
import { WORKOUT_ICONS } from './health-icons';

export function WorkoutRow({ workout, today, onOpen, menu }: { workout: HealthWorkout; today: string; onOpen: () => boolean; menu: () => RowMenu }) {
  const rowMenu = useRowContextMenu(menu);
  const { id, hue } = workoutKind(workout.kind);
  const v = workoutRowView(workout, today);
  return (
    <ListItem asChild className="min-h-16 cursor-pointer items-center gap-3 px-[13px] py-[9px]">
      <button type="button" onClick={(e) => onOpen() || rowMenu.onContextMenu(e)} onContextMenu={rowMenu.onContextMenu}>
        <ListItemLeading className="mt-0">
          <LeadingTile hue={hue} Icon={WORKOUT_ICONS[id]} />
        </ListItemLeading>
        <ListItemContent>
          <ListItemTitle className="text-[15px] font-semibold">{v.title}</ListItemTitle>
          <span className="block truncate text-[13px] text-muted-foreground">{v.sub}</span>
        </ListItemContent>
        {v.value && (
          <ListItemTrailing className="mt-0">
            <span className="text-[13.5px] font-semibold tabular-nums text-muted-foreground">{v.value}</span>
          </ListItemTrailing>
        )}
        {rowMenu.menu}
      </button>
    </ListItem>
  );
}
