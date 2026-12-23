'use client';

// FLUX-150 slice 1: household_tasks local-first store.
//
// Schema prerequisites (already shipped in FLUX-148):
//   - created_at / updated_at timestamptz with handle_times() BEFORE INSERT OR UPDATE trigger
//   - deleted boolean NOT NULL DEFAULT false
//   - INDEX (group_id, updated_at) for changesSince incremental pulls
//
// Usage in a page:
//   const tasks$ = householdTasks$(group?.id);
//   const allTasks = useRows(tasks$); // readable, not deleted, stable
//
//   const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(tasks$, currentUserId);
//   useReconnectSync(tasks$);
//
// Ticking a task off or reopening it goes through setTaskDone
// (modules/household/set-task-done.ts), which also makes a repeating task's
// next one. Never patch `done` by hand.

import { createGroupStore } from '../create-group-store';
import type { HouseholdTask } from '../../types';

export const householdTasks$ = createGroupStore<HouseholdTask>({
  collection: 'household_tasks',
  requiredFields: ['title'],
  storageName: 'household_tasks',
  // Rows can turn private for someone else (row-level security).
  privateRows: true,
});
