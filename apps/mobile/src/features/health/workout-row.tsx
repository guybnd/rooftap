// One workout in Health's Activity list: what it was, when and how far, and
// how long. Web twin: apps/web/src/components/health/workout-row.tsx.
import * as React from 'react';
import { workoutKind, workoutRowView, type HealthWorkout } from '@homeup/core';
import { LeadingTile, memoRow, ListItem, ListItemContent, ListItemLeading, ListItemTitle, ListItemTrailing, Text } from '@homeup/ui';
import { WORKOUT_ICONS } from './health-icons';

function WorkoutRowView({ workout, today, onOpen, onMenu }: { workout: HealthWorkout; today: string; onOpen: () => void; onMenu: () => void }) {
  const { id, hue } = workoutKind(workout.kind);
  const v = workoutRowView(workout, today);
  return (
    <ListItem accessibilityRole="button" onPress={onOpen} onLongPress={onMenu} className="min-h-16 items-center gap-3 px-[13px] py-[9px]">
      <ListItemLeading className="mt-0">
        <LeadingTile hue={hue} Icon={WORKOUT_ICONS[id]} />
      </ListItemLeading>
      <ListItemContent>
        <ListItemTitle numberOfLines={1} className="text-[15px] font-semibold">
          {v.title}
        </ListItemTitle>
        <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
          {v.sub}
        </Text>
      </ListItemContent>
      {v.value && (
        <ListItemTrailing className="mt-0">
          <Text className="text-[13.5px] font-semibold tabular-nums text-muted-foreground">{v.value}</Text>
        </ListItemTrailing>
      )}
    </ListItem>
  );
}

export const WorkoutRow = memoRow(WorkoutRowView);
