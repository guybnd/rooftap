// Health's Activity tab: the week so far, seven days with a picture for each
// workout, steps and sleep as two numbers, then every workout. Only the person
// sees it. What it shows comes from core (use-activity.ts).
// Web twin: apps/web/src/components/health/activity-tab.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { pageReady, useActivity } from '@homeup/core';
import { Button, EmptyState, GroupLabel, HueStat, ListGroup, OfflineNote, PageHead, Text, useRowMenuSheet, WeekBars, WeekSquares } from '@homeup/ui';
import { Dumbbell, Plus } from '@homeup/ui/src/icons';
import { PageScroll } from '@/components/page-scroll';
import { ModuleSettingsButton } from '@/features/settings/module-settings-sheet';
import { STAT_ICONS, WORKOUT_ICONS } from './health-icons';
import { WorkoutFormSheet } from './workout-form-sheet';
import { WorkoutRow } from './workout-row';

export function ActivityTab({ groupId, currentUserId, above }: { groupId: string; currentUserId: string | null | undefined; above: React.ReactNode }) {
  const page = useActivity({ groupId, currentUserId });
  const rowMenu = useRowMenuSheet();
  const { week, workouts, stats, chart } = page;
  const ready = pageReady(page.loaded, workouts);
  return (
    <>
      <PageScroll
        head={
          <PageHead
            above={above}
            title="Health"
            {...(ready ? week.lede : {})}
            actions={
              <>
                <OfflineNote />
                <ModuleSettingsButton moduleId="health" className="h-9 w-9" />
                <Button size="sm" onPress={page.addNew}>
                  <Plus size={14} className="text-primary-foreground" />
                  <Text className="text-sm font-medium text-primary-foreground">Add</Text>
                </Button>
              </>
            }
          />
        }
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {!ready ? null : (
          <>
            {(workouts.length > 0 || stats.length > 0) && (
              <WeekSquares
                hue="mint"
                title="This week"
                className="mb-3.5"
                days={week.days.map((d) => ({ key: d.day, letter: d.letter, label: d.label, Icon: d.kind && WORKOUT_ICONS[d.kind] }))}
              />
            )}
            {stats.length > 0 && (
              <View className="mb-3.5 flex-row gap-3">
                {stats.map(({ id, ...s }) => (
                  <HueStat key={id} Icon={STAT_ICONS[id]} {...s} />
                ))}
              </View>
            )}
            {chart && <WeekBars {...chart} className="mb-3.5" />}
            {workouts.length === 0 ? (
              <EmptyState
                icon={Dumbbell}
                title="No workouts yet"
                description="Add a run, the gym or a swim, and see your week at a glance. Only you see it."
                action={{ label: 'Add a workout', onPress: page.addNew, icon: <Plus size={14} className="text-primary-foreground" /> }}
              />
            ) : (
              <>
                <GroupLabel tone="later" className="mb-[9px]">
                  Workouts
                </GroupLabel>
                <ListGroup>
                  {workouts.map((w) => (
                    <WorkoutRow key={w.id} workout={w} today={page.today} onOpen={() => page.openWorkout(w) || rowMenu.open(page.rowMenu(w))} onMenu={() => rowMenu.open(page.rowMenu(w))} />
                  ))}
                </ListGroup>
              </>
            )}
          </>
        )}
      </PageScroll>
      {rowMenu.sheet}
      <WorkoutFormSheet form={page.form} />
    </>
  );
}
