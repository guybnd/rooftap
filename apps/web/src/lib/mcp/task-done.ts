import {
  DEFAULT_TIME_ZONE,
  nextCopyChecklistId,
  nextCopyId,
  planFinish,
  planReopen,
  type Checklist,
  type ChecklistTaskItem,
  type HouseholdTask,
  type RowChanges,
} from "@homeup/core";
import { personTimeZone, todayIn } from "@/lib/person-time-zone";
import type { HouseholdToolContext } from "./tool-kit";
import type { ToolData, ToolTable } from "./tool-data";

// Finishing or reopening a to-do from the Assistant: the same rows change as
// when someone ticks it in the app (core finish-task.ts), read and written
// through the privacy layer. Days are the person's, not the server's.

async function write<T extends { id: string }>(db: ToolData, table: ToolTable, { save, patch }: RowChanges<T>): Promise<void> {
  await db.put(table, save);
  for (const { id, patch: fields } of patch) await db.update(table, id, fields);
}

/** Ticks a to-do off or reopens it. Gives back the next one it made, when it repeats. */
export async function setTaskDoneOnServer(
  { admin, userId }: Pick<HouseholdToolContext, "admin" | "userId">,
  db: ToolData,
  task: HouseholdTask,
  done: boolean,
): Promise<{ next?: HouseholdTask }> {
  // Already in that state: change nothing, so a repeat never makes a second next one.
  if (task.done === done) return {};
  const listId = task.linked_checklist_id;
  const nextListId = nextCopyChecklistId(task.id);
  const [timeZone, next, lists, items] = await Promise.all([
    personTimeZone(admin, userId).catch(() => DEFAULT_TIME_ZONE),
    db.row<HouseholdTask>("household_tasks", nextCopyId(task.id)),
    listId ? db.rows<Checklist>("checklists", (q) => q.in("id", [listId, nextListId])) : [],
    listId ? db.rows<ChecklistTaskItem>("checklist_task_items", (q) => q.in("checklist_id", [listId, nextListId])) : [],
  ]);
  const state = {
    task,
    next,
    list: lists.find((l) => l.id === listId),
    items: items.filter((i) => i.checklist_id === listId),
    nextList: lists.find((l) => l.id === nextListId),
    nextItems: items.filter((i) => i.checklist_id === nextListId),
  };
  const { changes } = done
    ? planFinish(state, { today: todayIn(timeZone) })
    : planReopen(state, { completedDay: todayIn(timeZone, task.completed_at ? new Date(task.completed_at) : undefined) });

  // The service role has no signed-in person for the trigger to read, so say who.
  changes.tasks.patch = changes.tasks.patch.map((c) =>
    c.id === task.id ? { ...c, patch: { ...c.patch, completed_by: done ? userId : null } } : c,
  );
  // Lists before their items (a foreign key), and both before the to-do that opens them.
  await write(db, "checklists", changes.lists);
  await write(db, "checklist_task_items", changes.items);
  await write(db, "household_tasks", changes.tasks);
  return { next: changes.tasks.save[0] };
}
