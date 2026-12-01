// "Just me" from a to-do's row on the Tasks tab, Home and capture search:
// the switch (with an Undo pill) and a reassign that keeps the privacy rule.
// The rules live in core (modules/household/private-todo.ts); this binds the
// native toast.
import * as React from 'react';
import { createTaskPrivacyToggle, reassignTaskPatch, type HouseholdTask } from '@homeup/core';
import { createUndoPatchPresenter } from '@/lib/undo-toast';

export function useTaskPrivacy(patchRow: (id: string, patch: Partial<HouseholdTask>) => void, currentUserId: string | null) {
  const toggle = React.useMemo(() => createTaskPrivacyToggle(createUndoPatchPresenter<HouseholdTask>, patchRow), [patchRow]);
  return React.useMemo(
    () => ({
      reassign: (task: HouseholdTask, userId: string | null) => patchRow(task.id, reassignTaskPatch(task, userId, currentUserId)),
      togglePrivate: currentUserId ? (task: HouseholdTask) => toggle(task, currentUserId) : undefined,
    }),
    [patchRow, toggle, currentUserId]
  );
}
