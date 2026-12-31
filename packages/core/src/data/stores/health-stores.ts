'use client';

// Health module: the checks. Local-first like every group store, so the list
// works with no signal. The database keeps each check's reminder to-do in step
// (20261231004600_health.sql), so the apps only ever write the check. A check
// can vanish from this person's view when it stops being shared (row-level
// security), hence privateRows.

import { createGroupStore } from '../create-group-store';
import type { HealthDay, HealthWorkout } from '../../modules/health/activity';
import type { HealthCheck } from '../../modules/health/health';

export const healthChecks$ = createGroupStore<HealthCheck>({
  collection: 'health_checks',
  storageName: 'health_checks',
  requiredFields: ['title'],
  privateRows: true,
});

/** This person's own workouts and daily totals: nobody else's rows ever arrive. */
export const healthWorkouts$ = createGroupStore<HealthWorkout>({
  collection: 'health_workouts',
  storageName: 'health_workouts',
  requiredFields: ['day'],
});

export const healthDays$ = createGroupStore<HealthDay>({
  collection: 'health_days',
  storageName: 'health_days',
  requiredFields: ['day'],
});
