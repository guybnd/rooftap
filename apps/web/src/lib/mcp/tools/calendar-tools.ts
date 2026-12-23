import { z } from "zod";
import { MAX_EVENT_REMINDER_DAYS, assigneePatch, eventLink, assigneesOf, compareStrings, planEventCost, type CostItem, type GroupEvent, type EventCategory } from "@homeup/core";
import { personTimeZone, todayIn } from "@/lib/person-time-zone";
import { basic, DETAIL, fail, notAllMembers, ok, PEOPLE, PERSON, toolRegistrar, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";
import { eventOver, eventsTouching, localEventTimes, plannedEventTimes } from "../event-times";

// Native calendar events. A private event is its creator's (tool-data.ts).
// The Google Calendar overlay and appointments are not touched.

const EVENT_CATEGORIES: [EventCategory, ...EventCategory[]] = [
  "general",
  "medical",
  "social",
  "household",
  "finance",
  "school",
  "travel",
  "work",
];
const EVENT_BASIC = ["id", "title", "category", "starts_at", "ends_at", "is_all_day", "location", "notes"] as const;
/**
 * An event row for the Assistant, with everyone it is for. starts_at and
 * ends_at stay UTC (update_event takes them back); local_date, weekday,
 * local_start and local_end are the same times in the person's zone.
 */
export const eventRow = (e: GroupEvent, timeZone: string) => ({
  ...basic(e, EVENT_BASIC),
  ...localEventTimes(e, timeZone),
  assignee_user_ids: assigneesOf(e),
});

/** What the event tools say about times, so the model reads and writes the person's clock. */
const LOCAL_TIMES_NOTE =
  " starts_at and ends_at are UTC: when you tell the person a day or time, use local_date, weekday, local_start and local_end, which are in their time zone. An all-day event over several days has local_end_date, its last day.";
const WRITE_TIME =
  "The person's local time, YYYY-MM-DDTHH:MM with no offset (it is read in their time zone), or YYYY-MM-DD for an all-day event (its last day for ends_at).";

export function calendarTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { userId, admin, enabled } = ctx;
  const { tools, tool, db, groupId } = toolRegistrar(ctx);

  const peopleSchema = PEOPLE;
  const eventAssigneeSchema = PERSON.nullable()
    .optional()
    .describe("One household member (name or user id) the event is for; null for everyone. For several people use assignee_user_ids.");
  const reminderDaysSchema = z
    .array(z.number().int().min(0).max(MAX_EVENT_REMINDER_DAYS))
    .max(10)
    .optional()
    .describe(
      `Days before the event a reminder goes out (0 = on the day, up to ${MAX_EVENT_REMINDER_DAYS}). Left out on a new event: a week and a day before. [] = no reminders.`,
    );
  const notAMember = async (personId: string | null | undefined) => !!personId && (await notAllMembers(db, [personId]));
  // The event's own line in Costs, which the calendar keeps in step with it (useEventSave).
  const costOf = async (event: GroupEvent) =>
    event.cost_item_id && enabled.has("costs") ? await db.row<CostItem>("cost_items", event.cost_item_id) : null;
  const sortedDays = (days: number[]) => [...new Set(days)].sort((a, b) => b - a);

  tool(
    "get_upcoming_calendar_events",
    {
      description:
        "Native Rooftap calendar events still to come or under way, today's all-day ones included, visible to the authenticated user (excludes the Google Calendar overlay)." + LOCAL_TIMES_NOTE,
      inputSchema: {
        days: z.number().int().positive().max(90).optional(),
        detail: DETAIL,
      },
    },
    async ({ days, detail }) => {
      const now = new Date();
      const until = new Date(now.getTime() + (days ?? 30) * 24 * 60 * 60 * 1000);
      const timeZone = await personTimeZone(admin, userId);
      const events = await db.rows<GroupEvent>("events", (q) =>
        eventsTouching(q, todayIn(timeZone, now), todayIn(timeZone, until)).lte("starts_at", until.toISOString()),
      );
      const shaped = events
        .filter((e) => !eventOver(e, now, timeZone))
        .sort((a, b) => compareStrings(a.starts_at, b.starts_at))
        .map((e) => (detail === "full" ? { ...e, ...localEventTimes(e, timeZone) } : eventRow(e, timeZone)));
      return ok(shaped);
    },
  );

  tool(
    "create_event",
    {
      description:
        "Create a new native Rooftap calendar event, attributed to the authenticated user. Does not touch the Google Calendar overlay or appointments.",
      inputSchema: {
        title: z.string().min(1),
        starts_at: z.string().describe(WRITE_TIME),
        ends_at: z.string().optional().describe(WRITE_TIME),
        category: z.enum(EVENT_CATEGORIES).optional(),
        is_all_day: z.boolean().optional(),
        location: z.string().optional(),
        notes: z.string().optional(),
        private: z.boolean().optional(),
        assigned_to: eventAssigneeSchema,
        assignee_user_ids: peopleSchema,
        reminder_days: reminderDaysSchema,
      },
    },
    async ({
      title,
      starts_at,
      ends_at,
      category,
      is_all_day,
      location,
      notes,
      private: isPrivate,
      assigned_to,
      assignee_user_ids,
      reminder_days,
    }) => {
      if (await notAMember(assigned_to)) return fail("That person is not in this household");
      if (await notAllMembers(db, assignee_user_ids)) return fail("Someone in assignee_user_ids is not in this household");
      const timeZone = await personTimeZone(admin, userId);
      const times = plannedEventTimes(null, { starts_at, ends_at, is_all_day }, timeZone);
      if ("error" in times) return fail(times.error);
      const row: Record<string, unknown> = {
        id: crypto.randomUUID(),
        group_id: groupId,
        created_by: userId,
        title,
        category: category ?? "general",
        ...times,
        location: location ?? null,
        notes: notes ?? null,
        private: isPrivate ?? false,
        ...assigneePatch(assignee_user_ids ?? (assigned_to ? [assigned_to] : []), true),
        ...(reminder_days ? { reminder_days: sortedDays(reminder_days) } : {}),
        deleted: false,
      };
      await db.insert("events", row);
      const local = localEventTimes(row as unknown as GroupEvent, timeZone);
      return ok({ ...row, ...local, link: eventLink(row.id as string, local.local_date) });
    },
    null,
  );

  tool(
    "update_event",
    {
      description:
        "Update fields on an existing native Rooftap calendar event (title, times, category, all-day flag, location, notes, private flag, who it is for, reminders). Only the fields provided are changed; omit a field to leave it as-is. To move an event send starts_at alone: its end moves with it, and a date alone keeps its time of day. ends_at changes how long it is; null removes the end.",
      inputSchema: {
        event_id: z.string(),
        title: z.string().min(1).optional(),
        starts_at: z.string().optional().describe(WRITE_TIME),
        ends_at: z.string().nullable().optional().describe(WRITE_TIME),
        category: z.enum(EVENT_CATEGORIES).optional(),
        is_all_day: z.boolean().optional(),
        location: z.string().nullable().optional(),
        notes: z.string().nullable().optional(),
        private: z.boolean().optional(),
        assigned_to: eventAssigneeSchema,
        assignee_user_ids: peopleSchema,
        reminder_days: reminderDaysSchema,
      },
    },
    async ({ event_id, reminder_days, assignee_user_ids, ...patch }) => {
      const event = await db.row<GroupEvent>("events", event_id);
      if (!event) return fail("Event not found");
      if (await notAMember(patch.assigned_to)) return fail("That person is not in this household");
      if (await notAllMembers(db, assignee_user_ids)) return fail("Someone in assignee_user_ids is not in this household");
      const updates: Record<string, unknown> = {};
      if (reminder_days) updates.reminder_days = sortedDays(reminder_days);
      // One person by assigned_to replaces the list; assignee_user_ids sets everyone.
      if (assignee_user_ids !== undefined) Object.assign(updates, assigneePatch(assignee_user_ids ?? [], true));
      else if (patch.assigned_to !== undefined) Object.assign(updates, assigneePatch(patch.assigned_to ? [patch.assigned_to] : [], true));
      for (const key of ["title", "category", "location", "notes", "private"] as const) {
        if (patch[key] !== undefined) updates[key] = patch[key];
      }
      const timeZone = await personTimeZone(admin, userId);
      const { starts_at, ends_at, is_all_day } = patch;
      if (starts_at !== undefined || ends_at !== undefined || is_all_day !== undefined) {
        const times = plannedEventTimes(event, { starts_at, ends_at, is_all_day }, timeZone);
        if ("error" in times) return fail(times.error);
        Object.assign(updates, times);
      }
      if (Object.keys(updates).length > 0) {
        await db.update("events", event_id, updates);
      }
      const cost = updates.title === undefined ? null : await costOf(event);
      if (cost) {
        const { change } = planEventCost({
          event: { ...event, title: updates.title as string },
          existing: cost,
          amountCents: cost.amount,
          newId: () => crypto.randomUUID(),
          today: todayIn(timeZone),
        });
        if (change.kind === "update") await db.update("cost_items", change.id, change.patch);
      }
      const startsAt = (updates.starts_at as string | undefined) ?? event.starts_at;
      const isAllDay = (updates.is_all_day as boolean | undefined) ?? event.is_all_day;
      const local = localEventTimes({ starts_at: startsAt, is_all_day: isAllDay }, timeZone);
      return ok({ ok: true, id: event_id, link: eventLink(event_id, local.local_date) });
    },
    null,
  );

  tool(
    "delete_event",
    {
      description: "Soft-delete a native Rooftap calendar event, and the cost line it made in Costs when it has one.",
      inputSchema: { event_id: z.string() },
    },
    async ({ event_id }) => {
      const event = await db.row<GroupEvent>("events", event_id);
      if (!event) return fail("Event not found");
      const cost = await costOf(event);
      if (cost) await db.remove("cost_items", cost.id);
      await db.remove("events", event_id);
      return ok({ ok: true, id: event_id });
    },
    null,
  );

  return tools;
}
