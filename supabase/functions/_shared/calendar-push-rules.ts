// Which to-dos and viewings sit in a connected Google Calendar. Pure and
// import-free so core's vitest suite can check it
// (packages/core/src/calendar-push-rules.test.ts); calendar-push acts on a
// change and calendar-sync on what it finds, by the same rules.

export type EntityType = "task" | "appointment";
export type TriggerOp = "INSERT" | "UPDATE" | "DELETE";
// deno-lint-ignore no-explicit-any
export type EntityRecord = Record<string, any>;

/** Whether this insert/update/delete signal means "remove any pushed events" (Decision 3). */
export function isRemoveSignal(
  entityType: EntityType,
  type: TriggerOp,
  record: EntityRecord | null,
  oldRecord: EntityRecord | null,
): boolean {
  if (type === "DELETE") return true;
  if (!record) return false;
  // The app never hard-deletes: the removal signal is an UPDATE that sets `deleted`.
  if (record.deleted === true) return true;
  if (entityType !== "task") return false;

  // Completing a non-recurring to-do removes its calendar event too.
  if (record.done === true && oldRecord?.done !== true && !record.recurrence_days) return true;
  // Undated to-dos are never pushed — if a due_date was cleared, remove any mapping.
  if (!record.due_date) return true;

  return false;
}

/** Current-state eligibility check (used by calendar-sync's back-fill scan). */
export function shouldBePushed(entityType: EntityType, record: EntityRecord): boolean {
  if (record.deleted === true) return false;
  if (entityType === "appointment") return true;
  if (record.done === true && !record.recurrence_days) return false;
  return Boolean(record.due_date);
}
