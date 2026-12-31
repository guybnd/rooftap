'use client';

// Health's Activity tab: the week so far, seven days with a picture for each
// workout, steps and sleep as two numbers, then every workout. Only the person
// sees it. What it shows comes from core (use-activity.ts).
// Phone twin: apps/mobile/src/features/health/activity-tab.tsx.
import type { ReactNode } from 'react';
import { pageReady, useActivity } from '@homeup/core';
import { ModuleSettingsButton } from '@/components/module-settings-sheet';
import { EmptyState } from '@/components/ui/empty-state';
import { GroupLabel } from '@/components/ui/group-label';
import { HueStat, WeekBars, WeekSquares } from '@/components/ui/hue-block';
import { Dumbbell, Plus } from '@/components/ui/icons';
import { ListGroup } from '@/components/ui/list-item';
import { OfflineNote } from '@/components/ui/offline-note';
import { PageHead } from '@/components/ui/page-head';
import { cn } from '@/lib/utils';
import { STAT_ICONS, WORKOUT_ICONS } from './health-icons';
import { WorkoutFormSheet } from './workout-form-sheet';
import { WorkoutRow } from './workout-row';

export function ActivityTab({ groupId, currentUserId, above, wide }: { groupId: string; currentUserId: string | null | undefined; above: ReactNode; wide: boolean }) {
  const page = useActivity({ groupId, currentUserId });
  const { week, workouts, stats, chart } = page;
  const ready = pageReady(page.loaded, workouts);
  return (
    <>
      <PageHead
        layout="inline"
        className="mb-4"
        above={above}
        {...(ready ? week.lede : {})}
        actions={
          <>
            <OfflineNote />
            <ModuleSettingsButton moduleId="health" className="max-md:hidden" />
            <button type="button" onClick={page.addNew} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/80">
              <Plus className="h-4 w-4" />
              Add
            </button>
          </>
        }
      />
      {!ready ? null : (
        <div className={cn(wide && workouts.length > 0 && 'lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8')}>
          {(workouts.length > 0 || stats.length > 0) && (
            <div className="mb-3.5 space-y-3.5">
              <WeekSquares hue="mint" title="This week" days={week.days.map((d) => ({ key: d.day, letter: d.letter, label: d.label, Icon: d.kind && WORKOUT_ICONS[d.kind] }))} />
              {stats.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {stats.map(({ id, ...s }) => (
                    <HueStat key={id} Icon={STAT_ICONS[id]} {...s} />
                  ))}
                </div>
              )}
              {chart && <WeekBars {...chart} />}
            </div>
          )}
          {workouts.length === 0 ? (
            <EmptyState
              icon={Dumbbell}
              title="No workouts yet"
              description="Add a run, the gym or a swim, and see your week at a glance. Only you see it."
              action={{ label: 'Add a workout', onClick: page.addNew, icon: <Plus className="h-4 w-4" /> }}
            />
          ) : (
            <section>
              <GroupLabel tone="later" className="mb-[9px]">
                Workouts
              </GroupLabel>
              <ListGroup>
                {workouts.map((w) => (
                  <WorkoutRow key={w.id} workout={w} today={page.today} onOpen={() => page.openWorkout(w)} menu={() => page.rowMenu(w)} />
                ))}
              </ListGroup>
            </section>
          )}
        </div>
      )}
      <WorkoutFormSheet form={page.form} />
    </>
  );
}
