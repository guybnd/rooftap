import { z } from "zod";
import {
  dueInWords,
  HEALTH_KINDS,
  healthDonePatch,
  healthGroups,
  healthKind,
  healthNotice,
  nextDueAfter,
  ownsHealthCheck,
  repeatEveryLabel,
  type HealthCheck,
  type HealthKind,
  type IntervalUnit,
} from "@homeup/core";
import { compact, fail, ISO_DATE, names, notAllMembers, ok, personToday, toolRegistrar, USER_IDS, who, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";
import { linkedContacts, type LinkedContact } from "./linked-contacts";
import { linkedFiles, type LinkedFile } from "./linked-files";

// Health: the Assistant's household tools (.docs/modules.md section 14). Each
// name is in the module's manifest, which gates it on the module.
//
// A check is private from the start: only for the person who added it and the
// members they share it with. Household data goes through db (tool-data.ts),
// which holds every read and write to that, and leaves a private check out of
// the household's shared chat even for its owner. Its files and its clinic
// have their own privacy, so they are read through db too.

const KIND = z.enum(HEALTH_KINDS.map((k) => k.id) as [HealthKind, ...HealthKind[]]);
const UNIT = z.enum(["day", "week", "month", "year"]);
const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM, 24-hour");

/** A private check made here could not be found here again. */
const SHARED_CHAT = "This chat is the household's, so it can't keep a check to one person. Ask in a private chat, or show it to everyone.";

const FIELDS = {
  for_person: z.string().max(80).nullable().optional().describe("Who it is for when they have no account, like a child: their first name. Leave out for the person asking."),
  every_n: z.number().int().min(1).max(999).optional(),
  every_unit: UNIT.optional(),
  next_due: ISO_DATE.optional(),
  remind_days_before: z.number().int().min(0).max(365).nullable().optional().describe("Days before it is due to remind them to book. At most half of how often it comes round. null switches the reminder off."),
  notes: z.string().max(2000).nullable().optional(),
  shared_with_user_ids: USER_IDS.optional().describe("Household members who also see it. Only the person who added it can change this, and only when they ask."),
  everyone_sees_it: z.boolean().optional().describe("true shows it to the whole household, false makes it private. A new check with for_person is for everyone when this is left out."),
};

export function healthTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { admin, userId } = ctx;
  const { tools, tool, db, groupId } = toolRegistrar(ctx);

  /** The reminder's two columns from its one argument. */
  const remindPatch = (days: number | null | undefined): Partial<HealthCheck> =>
    days === undefined ? {} : days === null ? { remind: false } : { remind: true, remind_days_before: days };

  tool(
    "get_health_checks",
    {
      description:
        "Health: the checkups this person can see (dentist, eye test, blood work, yearly checkup), most urgent first. Each has an id, who it is for, how often, next_due, last_done, the booked visit, its files (referrals and results, with their expiry) and its clinic. When your answer uses a file, such as whether a referral is still good, always link that file with its own link. Use it for when something was last done or is due next. Never guess medical advice from it. search narrows by title, person or kind.",
      inputSchema: { search: z.string().max(100).optional(), include_paused: z.boolean().optional() },
    },
    async ({ search, include_paused }) => {
      const needle = search?.trim().toLowerCase();
      const [rows, today, members] = await Promise.all([db.rows<HealthCheck>("health_checks"), personToday(admin, userId), names(admin, groupId)]);
      const wanted = rows.filter(
        (c) => (include_paused || c.state === "active") && (!needle || [c.title, c.person_name ?? (c.created_by && members.get(c.created_by)), healthKind(c.kind).label].some((t) => t?.toLowerCase().includes(needle))),
      );
      const ids = wanted.map((c) => c.id);
      const [files, contacts] = await Promise.all([
        ctx.enabled.has("documents") ? linkedFiles(db, "health_check", ids) : new Map<string, LinkedFile[]>(),
        ctx.enabled.has("contacts") ? linkedContacts(db, "health_check", ids) : new Map<string, LinkedContact[]>(),
      ]);
      return ok({
        today,
        checks: healthGroups(wanted, today).flatMap((g) =>
          g.checks.map((c) =>
            compact({
              id: c.id,
              title: c.title,
              kind: c.kind,
              for: c.person_name ?? who(c.created_by, userId, members),
              status: g.label,
              every: repeatEveryLabel(c),
              next_due: c.next_due,
              due: c.next_due && c.state === "active" ? dueInWords(c.next_due, today) : undefined,
              last_done: c.last_done,
              booked_on: c.booked_on,
              booked_time: c.booked_time,
              reminder_days_before: c.remind ? c.remind_days_before : undefined,
              notes: c.notes,
              seen_by: c.private ? ["the person who added it", ...c.shared_with.map((id) => who(id, userId, members))] : "everyone",
              files: files.get(c.id),
              clinic: contacts.get(c.id),
              link: `/health?open=${c.id}`,
            }),
          ),
        ),
      });
    },
    { checks: [] },
  );

  tool(
    "add_health_check",
    {
      description:
        "Health: add a checkup that comes round. Only the person asking sees it, unless they say who else should; a check for a child is for the household. kind sets its picture. Say how often with every_n and every_unit (once a year when left out) and when it was last done or is next due. Then link its referral with link_document and its clinic with link_contact.",
      inputSchema: { title: z.string().min(1).max(200), kind: KIND.optional(), last_done: ISO_DATE.optional(), ...FIELDS },
    },
    async (args) => {
      if (await notAllMembers(db, args.shared_with_user_ids)) return fail("That person isn't in this household.");
      const today = await personToday(admin, userId);
      const every = { every_n: args.every_n ?? 1, every_unit: (args.every_unit ?? "year") as IntervalUnit };
      const last_done = args.last_done ?? null;
      const everyone = args.everyone_sees_it ?? (!!args.for_person?.trim() && args.shared_with_user_ids === undefined);
      if (!everyone && db.viewer.shared) return fail(SHARED_CHAT);
      const row = {
        id: crypto.randomUUID(),
        title: args.title.trim(),
        kind: args.kind ?? "other",
        person_name: args.for_person?.trim() || null,
        state: "active",
        ...every,
        next_due: args.next_due ?? (last_done ? nextDueAfter(every, last_done) : today),
        last_done,
        remind: true,
        remind_days_before: 21,
        ...remindPatch(args.remind_days_before),
        done_log: [],
        notes: args.notes?.trim() || null,
        private: !everyone,
        shared_with: everyone ? [] : (args.shared_with_user_ids ?? []).filter((id) => id !== userId),
        created_by: userId,
        deleted: false,
      };
      row.remind_days_before = healthNotice(row, row.remind_days_before);
      if (!row.title) return fail("A check needs a name");
      await db.insert("health_checks", row);
      return ok({ ok: true, id: row.id, title: row.title, next_due: row.next_due, reminder_days_before: row.remind ? row.remind_days_before : null, seen_by: row.private ? (row.shared_with.length ? "the people named" : "only you") : "everyone", link: `/health?open=${row.id}` });
    },
    null,
  );

  tool(
    "update_health_check",
    {
      description:
        "Health: act on one check (id from get_health_checks). action done records it done (done_on, today when left out), clears the booking and works out the next date; pause and resume stop and start it; delete removes it, only when they ask. booked_on with booked_time saves the visit they booked, booked_on null clears it. Without action, changes its settings.",
      inputSchema: {
        check_id: z.string(),
        action: z.enum(["done", "pause", "resume", "delete"]).optional(),
        done_on: ISO_DATE.optional(),
        booked_on: ISO_DATE.nullable().optional(),
        booked_time: TIME.nullable().optional(),
        title: z.string().min(1).max(200).optional(),
        kind: KIND.optional(),
        ...FIELDS,
      },
    },
    async (args) => {
      const [check, today] = await Promise.all([db.row<HealthCheck>("health_checks", args.check_id), personToday(admin, userId)]);
      if (!check) return fail("Check not found");
      if (args.action === "delete") {
        if (check.private && !ownsHealthCheck(check, userId)) return fail("Only the person who added it can delete it.");
        await db.remove("health_checks", check.id);
        return ok({ ok: true, deleted: check.title });
      }
      if (args.action === "done" && args.done_on && args.done_on > today) return fail("That day is still to come. Save it as booked_on.");
      if (await notAllMembers(db, args.shared_with_user_ids)) return fail("That person isn't in this household.");
      const patch: Partial<HealthCheck> = { ...remindPatch(args.remind_days_before) };
      if (args.title !== undefined) {
        if (!args.title.trim()) return fail("A check needs a name");
        patch.title = args.title.trim();
      }
      if (args.kind !== undefined) patch.kind = args.kind;
      if (args.for_person !== undefined) patch.person_name = args.for_person?.trim() || null;
      if (args.every_n !== undefined) patch.every_n = args.every_n;
      if (args.every_unit !== undefined) patch.every_unit = args.every_unit;
      if (args.notes !== undefined) patch.notes = args.notes?.trim() || null;
      // The new schedule first: "done, and make it every 2 years" counts the next date the new way.
      if (args.action === "done") Object.assign(patch, healthDonePatch({ ...check, ...patch }, args.done_on ?? today, userId));
      else if (args.action) patch.state = args.action === "pause" ? "paused" : "active";
      if (args.next_due !== undefined) patch.next_due = args.next_due;
      if (args.booked_on !== undefined) Object.assign(patch, { booked_on: args.booked_on, booked_time: args.booked_on ? (args.booked_time ?? null) : null });
      else if (args.booked_time !== undefined) {
        if (!check.booked_on || args.action === "done") return fail("Say which day the visit is.");
        patch.booked_time = args.booked_time;
      }
      if (args.everyone_sees_it !== undefined) Object.assign(patch, args.everyone_sees_it ? { private: false, shared_with: [] } : { private: true, shared_with: check.private ? check.shared_with : [] });
      if (args.shared_with_user_ids !== undefined) Object.assign(patch, { private: true, shared_with: args.shared_with_user_ids.filter((id) => id !== check.created_by) });
      if (patch.private && db.viewer.shared) return fail(SHARED_CHAT);
      if (Object.keys(patch).length === 0) return fail("Nothing to change.");
      const now = { ...check, ...patch };
      const notice = healthNotice(now, now.remind_days_before);
      if (notice !== now.remind_days_before) patch.remind_days_before = notice;
      await db.update("health_checks", check.id, patch);
      return ok(compact({ ok: true, id: check.id, title: now.title, next_due: now.next_due, booked_on: now.booked_on, booked_time: now.booked_time, state: patch.state, reminder_days_before: patch.remind_days_before, link: `/health?open=${check.id}` }));
    },
    null,
  );

  return tools;
}
