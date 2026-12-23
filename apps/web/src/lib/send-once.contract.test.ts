// A push that fails for one person is tried again for that person only
// (HOUP-1185), against the real tables: what each timed push writes down
// before it sends, and how a second run finds who is still owed it.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { binNightNote, leaveNote, sendOnce, summaryNote, type PushNote } from "../../../../supabase/functions/_shared/send-once";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const admin = URL_ && KEY ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;

describe.skipIf(!admin)("a push that fails for one person", () => {
  const db = admin!;
  const groupId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const startsAt = "2026-12-24T08:00:00+00:00";
  let ava = "";
  let ben = "";

  const must = async (query: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await query;
    if (error) throw new Error(error.message);
  };

  beforeAll(async () => {
    [ava, ben] = await Promise.all(
      [1, 2].map(async () => {
        const { data, error } = await db.auth.admin.createUser({ email: `once-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), email_confirm: true });
        if (error) throw new Error(error.message);
        return data.user.id;
      }),
    );
    await must(db.from("groups").insert({ id: groupId, name: "Home", created_by: ava }));
    await must(db.from("events").insert({ id: eventId, group_id: groupId, created_by: ava, title: "Dentist", starts_at: startsAt }));
  });

  afterAll(async () => {
    await must(db.from("groups").delete().eq("id", groupId));
    for (const id of [ava, ben]) await db.auth.admin.deleteUser(id);
  });

  /** One run of the job: who it tried, with the sends of `down` failing. */
  async function run(note: PushNote, to: string[], down: string[] = []) {
    const tried: string[] = [];
    await sendOnce(db, note, to, async (ids) => {
      tried.push(...ids);
      const missed = ids.filter((id) => down.includes(id));
      return { sent: ids.length - missed.length, pruned: 0, reached: ids.filter((id) => !down.includes(id)), missed };
    });
    return tried;
  }

  it("bin night tries only the person it missed, until it arrives", async () => {
    const night = () => binNightNote(groupId, "2026-12-24", new Date());
    expect(await run(night(), [ava, ben], [ben])).toEqual([ava, ben]);
    expect(await run(night(), [ava, ben], [ben])).toEqual([ben]);
    expect(await run(night(), [ava, ben])).toEqual([ben]);
    expect(await run(night(), [ava, ben])).toEqual([]);
  });

  it("gives a bin night to one of two runs at once, also on the second try", async () => {
    const night = (date: string) => binNightNote(groupId, date, new Date());
    const twice = async (date: string) => (await Promise.all([run(night(date), [ava, ben]), run(night(date), [ava, ben])])).flat();
    expect(await twice("2026-12-30")).toHaveLength(2);
    await run(night("2026-12-31"), [ava, ben], [ava, ben]);
    expect(await twice("2026-12-31")).toHaveLength(2);
  });

  /** A run half an hour before the time to leave, or `minutes` before it. */
  const leave = (start = startsAt, minutes = 30) => {
    const leaveBy = new Date(Date.parse(start) - 20 * 60_000);
    return leaveNote(eventId, start, leaveBy, new Date(leaveBy.getTime() - minutes * 60_000));
  };

  it("time to leave keeps the note of who got it, and drops the one it missed", async () => {
    const note = leave();
    const noted = async () => ((await db.from("event_leave_notices").select("user_id").eq("event_id", eventId)).data ?? []).map((r) => r.user_id);
    await run(note, [ava]);
    await run(note, [ben], [ben]);
    expect(await noted()).toEqual([ava]);
    await run(note, [ben]);
    expect((await noted()).sort()).toEqual([ava, ben].sort());
  });

  it("time to leave goes to one of two runs at once, and again when the event moves", async () => {
    const moved = "2026-12-24T09:00:00+00:00";
    const twice = async () => (await Promise.all([run(leave(moved), [ava, ben]), run(leave(moved), [ava, ben])])).flat().sort();
    expect(await twice()).toEqual([ava, ben].sort());
    expect(await twice()).toEqual([]);
  });

  it("time to leave is not tried again once it is time to go", async () => {
    const later = "2026-12-24T10:00:00+00:00";
    expect(await run(leave(later, 10), [ben], [ben])).toEqual([ben]);
    expect(await run(leave(later, 4), [ben], [ben])).toEqual([ben]);
    expect(await run(leave(later, -1), [ben])).toEqual([]);
  });

  it("a morning summary is tried again, and the second try says so", async () => {
    const first = summaryNote(ben, "2026-12-24", new Date());
    expect([await run(first, [ben], [ben]), first.retry]).toEqual([[ben], false]);
    const second = summaryNote(ben, "2026-12-24", new Date());
    expect([await run(second, [ben]), second.retry]).toEqual([[ben], true]);
    expect(await run(summaryNote(ben, "2026-12-24", new Date()), [ben])).toEqual([]);

    const two = async () => (await Promise.all([1, 2].map(() => run(summaryNote(ben, "2026-12-25", new Date()), [ben])))).flat();
    expect(await two()).toEqual([ben]);
    await db.from("morning_summary_pushes").update({ sent_at: new Date(0).toISOString() }).eq("user_id", ben).eq("local_date", "2026-12-25");
    expect(await two()).toEqual([ben]);
  });
});
