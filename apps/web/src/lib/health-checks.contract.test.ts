// @vitest-environment node
//
// Who sees a health check, and its reminder's two stages (book, then the
// visit), against a real Supabase database: both live in policies and
// triggers, and devices send whole rows back, so only the database can say.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { addDaysISO } from "@homeup/core";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CARE_DONE_CASES } from "../../../../packages/core/src/test/care-done-cases";
import { todayIn } from "./person-time-zone";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const connect = () => createClient(URL_!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

type Row = Record<string, unknown>;
interface Person {
  id: string;
  db: SupabaseClient;
}

async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

describe.skipIf(!URL_ || !KEY)("health checks in the database", () => {
  const today = todayIn("Australia/Sydney");
  let admin: SupabaseClient;
  let mum: Person;
  let dad: Person;
  let gran: Person;
  let groupId = "";

  const person = async (): Promise<Person> => {
    const email = `health-${crypto.randomUUID()}@example.com`;
    const password = crypto.randomUUID();
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw new Error(error.message);
    const db = connect();
    const signedIn = await db.auth.signInWithPassword({ email, password });
    if (signedIn.error) throw new Error(signedIn.error.message);
    return { id: data.user.id, db };
  };

  beforeAll(async () => {
    admin = connect();
    [mum, dad, gran] = await Promise.all([person(), person(), person()]);
  });

  afterAll(async () => {
    await must(admin.from("groups").delete().eq("id", groupId).select());
    for (const p of [mum, dad, gran]) await admin.auth.admin.deleteUser(p.id);
  });

  beforeEach(async () => {
    if (groupId) await must(admin.from("groups").delete().eq("id", groupId).select());
    groupId = crypto.randomUUID();
    await must(admin.from("groups").insert({ id: groupId, name: "Home", created_by: mum.id }).select());
    await must(
      admin
        .from("group_members")
        .upsert([mum, dad, gran].map((p, i) => ({ group_id: groupId, user_id: p.id, role: i === 0 ? "owner" : "member" })), { onConflict: "group_id,user_id", ignoreDuplicates: true })
        .select(),
    );
  });

  /** Adds a check the way a device does: an upsert of a whole row. */
  const add = (who: Person, fields: Row = {}) =>
    must(who.db.from("health_checks").upsert({ id: crypto.randomUUID(), group_id: groupId, title: "Dentist", created_by: who.id, next_due: addDaysISO(today, 60), ...fields }).select().single()) as Promise<Row>;
  /** A device sends its whole copy back with one thing changed. */
  const send = (who: Person, row: Row, change: Row) => must(who.db.from("health_checks").upsert({ ...row, ...change }).select().single()) as Promise<Row>;
  const seen = async (who: Person) => (await must(who.db.from("health_checks").select("id").eq("group_id", groupId).eq("deleted", false))).map((r) => r.id);
  const read = async (id: unknown) => (await must(admin.from("health_checks").select().eq("id", id as string).single())) as Row;
  const reminders = async (who: SupabaseClient = admin) =>
    must(who.from("household_tasks").select("id, title, due_date, template_key, private, assigned_to").eq("group_id", groupId).like("template_key", "health-reminder:%").eq("done", false).eq("deleted", false)) as Promise<Row[]>;
  const tick = (id: unknown, done: boolean, on = `${today}T02:00:00Z`) =>
    must(admin.from("household_tasks").update({ done, completed_at: done ? on : null, completed_by: done ? mum.id : null }).eq("id", id as string).select());

  describe("who sees one", () => {
    it("only the person who added it, until they share it by name", async () => {
      const check = await add(mum);
      expect(check.private).toBe(true);
      expect([await seen(mum), await seen(dad), await seen(gran)]).toEqual([[check.id], [], []]);

      const shared = await send(mum, check, { shared_with: [dad.id] });
      expect([await seen(mum), await seen(dad), await seen(gran)]).toEqual([[check.id], [check.id], []]);

      await send(mum, shared, { shared_with: [] });
      expect(await seen(dad)).toEqual([]);
    });

    it("everyone at home when it is not private", async () => {
      const check = await add(mum, { title: "Eye test", person_name: "Leo", private: false });
      expect([await seen(mum), await seen(dad), await seen(gran)]).toEqual([[check.id], [check.id], [check.id]]);
    });

    it("the person it is shared with can change its date, not who sees it, and cannot delete it", async () => {
      const check = await add(mum, { shared_with: [dad.id] });
      const due = addDaysISO(today, 90);
      const after = await send(dad, check, { next_due: due, private: false, shared_with: [dad.id, gran.id], created_by: dad.id, deleted: true });
      expect(after).toMatchObject({ next_due: due, private: true, shared_with: [dad.id], created_by: mum.id, deleted: false });
      expect(await seen(gran)).toEqual([]);
    });

    it("a row can be removed for good by the person who added it, not by someone it is shared with", async () => {
      const check = await add(mum, { shared_with: [dad.id] });
      expect(await must(dad.db.from("health_checks").delete().eq("id", check.id as string).select())).toEqual([]);
      expect(await seen(mum)).toEqual([check.id]);
      expect(await must(mum.db.from("health_checks").delete().eq("id", check.id as string).select())).toHaveLength(1);
    });

    it("sharing one sends its clinic to the other person's device again", async () => {
      const check = await add(mum);
      const contact = crypto.randomUUID();
      await must(mum.db.from("contacts").insert({ id: contact, group_id: groupId, name: "Smile Dental", created_by: mum.id }).select());
      const [link] = await must(mum.db.from("contact_links").insert({ group_id: groupId, contact_id: contact, entity_type: "health_check", entity_id: check.id }).select());
      await send(mum, check, { shared_with: [dad.id] });
      const since = await must(dad.db.from("contact_links").select("id").eq("group_id", groupId).gt("updated_at", link.updated_at));
      expect(since.map((l) => l.id)).toEqual([link.id]);
    });

    it("someone else cannot take over a check they do not see, or add one in another name", async () => {
      const check = await add(mum);
      const taken = await dad.db.from("health_checks").upsert({ ...check, created_by: dad.id, title: "Mine now" }).select();
      expect(taken.error).not.toBeNull();
      expect(await read(check.id)).toMatchObject({ title: "Dentist", created_by: mum.id });
      expect((await add(dad, { created_by: mum.id })).created_by).toBe(dad.id);
      expect(await seen(mum)).toEqual([check.id]);
    });

    it("sharing names other members only, and nobody once the whole household sees it", async () => {
      const check = await add(mum, { shared_with: [mum.id, dad.id, crypto.randomUUID()] });
      expect(check.shared_with).toEqual([dad.id]);
      expect((await send(mum, check, { private: false })).shared_with).toEqual([]);
    });

    it("someone who leaves the household is taken off", async () => {
      const check = await add(mum, { shared_with: [dad.id, gran.id] });
      await must(admin.from("group_members").delete().eq("group_id", groupId).eq("user_id", dad.id).select());
      expect((await read(check.id)).shared_with).toEqual([gran.id]);
    });

    it("its files and its clinic show only to people who see it", async () => {
      const check = await add(mum);
      const contact = (await must(mum.db.from("contacts").insert({ group_id: groupId, name: "Northside", created_by: mum.id, private: false }).select().single())) as Row;
      await must(mum.db.from("contact_links").insert({ group_id: groupId, contact_id: contact.id, entity_type: "health_check", entity_id: check.id }).select());
      const links = async (who: Person) => (await must(who.db.from("contact_links").select("id").eq("group_id", groupId))).length;
      expect([await links(mum), await links(dad)]).toEqual([1, 0]);
      const byDad = await dad.db.from("contact_links").insert({ group_id: groupId, contact_id: contact.id, entity_type: "health_check", entity_id: check.id }).select();
      expect(byDad.error).not.toBeNull();
      await send(mum, check, { shared_with: [dad.id] });
      expect([await links(dad), await links(gran)]).toEqual([1, 0]);
    });
  });

  describe("its reminder", () => {
    it("says book it, some weeks before, only to the person who added it", async () => {
      const check = await add(mum, { shared_with: [dad.id] });
      expect(await reminders()).toMatchObject([
        { title: "Book: Dentist", due_date: addDaysISO(today, 39), template_key: `health-reminder:${check.id}:book:${check.next_due}`, private: true, assigned_to: mum.id },
      ]);
      expect([(await reminders(mum.db)).length, (await reminders(dad.db)).length]).toEqual([1, 0]);
    });

    it("names the child, and is for the household when the check is", async () => {
      await add(mum, { title: "Eye test", person_name: "Leo", private: false });
      expect(await reminders(dad.db)).toMatchObject([{ title: "Book: Eye test (Leo)", private: false, assigned_to: null }]);
    });

    it("is due today when the date is closer than the notice", async () => {
      await add(mum, { next_due: addDaysISO(today, 5) });
      expect(await reminders()).toMatchObject([{ due_date: today }]);
    });

    it("turns private and back with its check", async () => {
      const check = await add(mum, { private: false });
      const now = await send(mum, check, { private: true });
      expect(await reminders()).toMatchObject([{ private: true, assigned_to: mum.id }]);
      expect(await reminders(dad.db)).toEqual([]);
      await send(mum, now, { private: false });
      expect(await reminders(dad.db)).toHaveLength(1);
    });

    it("becomes the visit once it is booked, and goes back when the booking is cleared", async () => {
      const check = await add(mum);
      const on = addDaysISO(today, 12);
      const booked = await send(mum, check, { booked_on: on, booked_time: "09:30" });
      expect(await reminders()).toMatchObject([{ title: "Dentist, 9:30", due_date: on, template_key: `health-reminder:${check.id}:visit:${on}` }]);
      await send(mum, booked, { booked_on: null, booked_time: null });
      expect(await reminders()).toMatchObject([{ title: "Book: Dentist", due_date: addDaysISO(today, 39) }]);
    });

    it("ticking 'book' leaves the check as it is, and the visit still gets its own", async () => {
      const check = await add(mum);
      await tick((await reminders())[0].id, true);
      expect(await read(check.id)).toMatchObject({ next_due: check.next_due, last_done: null, done_log: [] });
      expect(await reminders()).toEqual([]);
      await send(mum, check, { notes: "Bring the card" });
      expect(await reminders()).toEqual([]);
      const on = addDaysISO(today, 12);
      await send(mum, check, { booked_on: on });
      expect(await reminders()).toMatchObject([{ title: "Dentist", due_date: on }]);
    });

    it("ticking the visit logs it and sets the next date, and reopening it puts everything back", async () => {
      const check = await add(mum, { next_due: today, last_done: addDaysISO(today, -400), booked_on: today, booked_time: "14:05", every_n: 6, every_unit: "month" });
      const [visit] = await reminders();
      await tick(visit.id, true);
      const after = await read(check.id);
      expect(after).toMatchObject({ last_done: today, booked_on: null, booked_time: null });
      expect(after.done_log).toHaveLength(1);
      expect(String(after.next_due) > addDaysISO(today, 150)).toBe(true);
      expect(await reminders()).toMatchObject([{ title: "Book: Dentist", template_key: `health-reminder:${check.id}:book:${after.next_due}` }]);

      await tick(visit.id, false);
      expect(await read(check.id)).toMatchObject({ next_due: today, last_done: addDaysISO(today, -400), booked_on: today, booked_time: "14:05", done_log: [] });
      expect((await reminders()).map((r) => r.id)).toEqual([visit.id]);
    });

    it("asks again when an early visit leaves the date where it was, or a booking is called off", async () => {
      // Done four months ago, due in eight: this visit is for no date yet.
      const due = addDaysISO(today, 240);
      const check = await add(mum, { next_due: due, last_done: addDaysISO(today, -20), every_n: 6, every_unit: "month" });
      await tick((await reminders())[0].id, true);
      const booked = await send(mum, check, { booked_on: today });
      await send(mum, booked, { booked_on: null });
      expect(await reminders()).toMatchObject([{ title: "Book: Dentist", due_date: addDaysISO(due, -21) }]);

      await tick((await reminders())[0].id, true);
      await send(mum, check, { booked_on: today });
      const [visit] = await reminders();
      await tick(visit.id, true);
      expect(await read(check.id)).toMatchObject({ next_due: due, booked_on: null });
      expect(await reminders()).toMatchObject([{ title: "Book: Dentist", due_date: addDaysISO(due, -21) }]);
      await tick(visit.id, false);
      expect((await reminders()).map((r) => r.id)).toEqual([visit.id]);
    });

    it("reopening an old visit changes nothing once the next one is booked, and keeps a newer date", async () => {
      const check = await add(mum, { next_due: today, booked_on: today });
      const [visit] = await reminders();
      await tick(visit.id, true);
      const newer = { next_due: addDaysISO(today, 300), booked_on: addDaysISO(today, 100), booked_time: "00:30" };
      await send(mum, await read(check.id), newer);
      expect(await reminders()).toMatchObject([{ title: "Dentist, 0:30" }]);
      await tick(visit.id, false);
      expect(await read(check.id)).toMatchObject({ ...newer, last_done: today, done_log: [{ on: today }] });

      const other = await add(mum, { title: "Eyes", next_due: today, booked_on: today });
      const eyes = (await reminders()).find((r) => r.title === "Eyes")!;
      await tick(eyes.id, true);
      await send(mum, await read(other.id), { next_due: newer.next_due });
      await tick(eyes.id, false);
      expect(await read(other.id)).toMatchObject({ next_due: newer.next_due, booked_on: today, last_done: null, done_log: [] });
    });

    it.each([{ remind: false }, { state: "paused" }, { deleted: true }, { next_due: null }])("goes with %o", async (change) => {
      const check = await add(mum);
      const after = await mum.db.from("health_checks").upsert({ ...check, ...change });
      expect(after.error).toBeNull();
      expect(await reminders()).toEqual([]);
    });

    // The date rule is shared with Home care, so it is held to the same table.
    it.each(CARE_DONE_CASES.filter((c) => !c.job.season_month))("a visit moves the date as the app does: $name", async ({ job, finishes }) => {
      const check = await add(mum, job);
      for (const { on, next, last } of finishes) {
        await must(admin.from("health_checks").update({ booked_on: on }).eq("id", check.id as string).select());
        await tick((await reminders())[0].id, true, `${on}T02:00:00Z`);
        const after = await read(check.id);
        expect([on, after.next_due, after.last_done]).toEqual([on, next, last ?? on]);
      }
    });
  });
});
