// The database's own rules for home care reminders and bin turns, against a
// real Supabase database: they live in triggers, so only a database can say
// whether a job done early keeps its reminders, or whose turn the bins are
// once somebody moved out.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { addDaysISO, binRotationAnchor, binTurn, careDonePatch, type CareJob } from "@homeup/core";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CARE_DONE_CASES } from "../../../../packages/core/src/test/care-done-cases";
import { todayIn } from "./person-time-zone";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const admin = URL_ && KEY ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;

async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

describe.skipIf(!admin)("reminders and turns in the database", () => {
  const db = admin!;
  const today = todayIn("Australia/Sydney");
  let people: string[] = [];
  let groupId = "";

  beforeAll(async () => {
    people = await Promise.all(
      [1, 2, 3].map(async () => {
        const { data, error } = await db.auth.admin.createUser({ email: `turn-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), email_confirm: true });
        if (error) throw new Error(error.message);
        return data.user.id;
      }),
    );
  });

  afterAll(async () => {
    await must(db.from("groups").delete().eq("id", groupId).select());
    for (const id of people) await db.auth.admin.deleteUser(id);
  });

  beforeEach(async () => {
    if (groupId) await must(db.from("groups").delete().eq("id", groupId).select());
    groupId = crypto.randomUUID();
    await must(db.from("groups").insert({ id: groupId, name: "Home", created_by: people[0] }).select());
    await must(
      db
        .from("group_members")
        .upsert(people.map((id, i) => ({ group_id: groupId, user_id: id, role: i === 0 ? "owner" : "member" })), { onConflict: "group_id,user_id", ignoreDuplicates: true })
        .select(),
    );
  });

  describe("a home care job done early", () => {
    const month = (iso: string) => Number(iso.slice(5, 7));
    const nextMonth = `${addDaysISO(`${today.slice(0, 7)}-01`, 32).slice(0, 7)}-01`;

    it.each([
      ["a weekly job reminded a week before", { every_n: 1, every_unit: "week", next_due: addDaysISO(today, 7), remind_days_before: 7 }, addDaysISO(today, 14)],
      ["a season job done the month before", { season_month: month(nextMonth), every_n: 1, every_unit: "year", next_due: nextMonth, remind_days_before: 30 }, `${Number(nextMonth.slice(0, 4)) + 1}${nextMonth.slice(4)}`],
      ["a job done late", { every_n: 1, every_unit: "week", next_due: addDaysISO(today, -3), remind_days_before: 0 }, addDaysISO(today, 7)],
    ])("%s gets its next reminder, and an undo takes it back", async (_, fields, next) => {
      const job = await must(db.from("care_jobs").insert({ group_id: groupId, title: "Clean the filter", created_by: people[0], ...fields }).select().single());
      const open = async () => must(db.from("household_tasks").select("id, template_key").eq("group_id", groupId).eq("done", false).eq("deleted", false));
      const [first] = await open();
      expect(first.template_key).toBe(`care-reminder:${job.id}:${fields.next_due}`);

      await must(db.from("household_tasks").update({ done: true, completed_at: new Date().toISOString(), completed_by: people[0] }).eq("id", first.id).select());
      const after = await must(db.from("care_jobs").select().eq("id", job.id).single());
      expect(after.next_due).toBe(next);
      expect((await open()).map((t) => t.template_key)).toEqual([`care-reminder:${job.id}:${next}`]);
      // The app's own Done says the same.
      expect(careDonePatch(job as CareJob, today, people[0]).next_due).toBe(next);

      await must(db.from("household_tasks").update({ done: false, completed_at: null, completed_by: null }).eq("id", first.id).select());
      expect((await must(db.from("care_jobs").select().eq("id", job.id).single())).next_due).toBe(fields.next_due);
      expect((await open()).map((t) => t.id)).toEqual([first.id]);
    });
  });

  describe("a ticked home care reminder moves the job as the app does", () => {
    it.each(CARE_DONE_CASES)("$name", async ({ job: fields, finishes }) => {
      const job = await must(db.from("care_jobs").insert({ group_id: groupId, title: "Clean the filter", created_by: people[0], ...fields }).select().single());
      const read = async () => (await must(db.from("care_jobs").select().eq("id", job.id).single())) as CareJob;
      const open = async () => must(db.from("household_tasks").select("id, template_key").eq("group_id", groupId).eq("done", false).eq("deleted", false));
      for (const { on, next, last } of finishes) {
        const before = await read();
        const [reminder] = await open();
        await must(db.from("household_tasks").update({ done: true, completed_at: `${on}T02:00:00Z`, completed_by: people[0] }).eq("id", reminder.id).select());
        const after = await read();
        expect([on, after.next_due, after.last_done]).toEqual([on, next, last ?? on]);
        const { next_due, last_done } = careDonePatch(before, on, people[0]);
        expect([next_due, last_done]).toEqual([after.next_due, after.last_done]);
        // There is always one reminder for the date the job is due.
        expect((await open()).map((t) => t.template_key)).toEqual([`care-reminder:${job.id}:${next}`]);
      }
    });

    it("a second tick in one day comes back on the due day, and reopening it leaves one reminder", async () => {
      const due = addDaysISO(today, 7);
      const job = await must(
        db.from("care_jobs").insert({ group_id: groupId, title: "Mop", created_by: people[0], every_n: 1, every_unit: "week", next_due: today, remind_days_before: 7 }).select().single(),
      );
      const open = async () => must(db.from("household_tasks").select("id, template_key, due_date").eq("group_id", groupId).eq("done", false).eq("deleted", false));
      const tick = async (id: string, done: boolean) =>
        must(db.from("household_tasks").update({ done, completed_at: done ? new Date().toISOString() : null, completed_by: done ? people[0] : null }).eq("id", id).select());
      await tick((await open())[0].id, true);
      const [second] = await open();
      await tick(second.id, true);
      expect(await open()).toMatchObject([{ template_key: `care-reminder:${job.id}:${due}`, due_date: due }]);
      await tick(second.id, false);
      expect((await open()).map((t) => t.id)).toEqual([second.id]);
      expect(await must(db.from("care_jobs").select("next_due, last_done").eq("id", job.id).single())).toEqual({ next_due: due, last_done: today });
    });
  });

  describe("someone who moves out", () => {
    // Bins go out tomorrow; the anchor is a collection some weeks back.
    const collection = addDaysISO(today, 1);
    const plan = async (weeksBack: number) => {
      await must(
        db.from("bin_streams").insert({ group_id: groupId, name: "Red", weekday: new Date(`${collection}T00:00:00Z`).getUTCDay(), anchor_date: collection }).select(),
      );
      return must(
        db.from("bin_plans").insert({ group_id: groupId, rotation: people, rotation_anchor: addDaysISO(collection, -7 * weeksBack) }).select().single(),
      );
    };
    const turns = async (id: string) => {
      const now = await must(db.from("bin_plans").select("rotation, rotation_anchor").eq("id", id).single());
      return [0, 1, 2].map((w) => people.indexOf(binTurn(now, addDaysISO(collection, 7 * w))!));
    };
    const leaves = (i: number) => must(db.from("group_members").delete().eq("group_id", groupId).eq("user_id", people[i]).select());

    it("leaves the coming turn with whoever had it", async () => {
      const { id } = await plan(8); // the third person's turn
      expect(await turns(id)).toEqual([2, 0, 1]);
      await leaves(1);
      expect(await turns(id)).toEqual([2, 0, 2]);
    });

    it("hands their own coming turn to the next person", async () => {
      const { id } = await plan(4); // the second person's turn
      expect(await turns(id)).toEqual([1, 2, 0]);
      await leaves(1);
      expect(await turns(id)).toEqual([2, 0, 2]);
    });

    it.each([0, 1, 2])("gives the turns that unticking person %i in Bin night gives", async (gone) => {
      const { id, rotation, rotation_anchor } = await plan(8);
      const rest = people.filter((_, i) => i !== gone);
      const unticked = { rotation: rest, rotation_anchor: binRotationAnchor({ rotation, rotation_anchor }, rest, today, collection) };
      await leaves(gone);
      expect(await turns(id)).toEqual([0, 1, 2].map((w) => people.indexOf(binTurn(unticked, addDaysISO(collection, 7 * w))!)));
    });

    it("leaves the last one with every turn", async () => {
      const { id } = await plan(4);
      await leaves(1);
      await leaves(2);
      expect(await turns(id)).toEqual([0, 0, 0]);
    });
  });
});
