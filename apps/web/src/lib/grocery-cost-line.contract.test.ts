// A shopping trip's line in Costs beside the other grocery costs of that day,
// against a real Supabase database: one line per day is a rule of the index,
// and only for the trip's own lines.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { createClient } from "@supabase/supabase-js";
import { reopenTrip, syncTripLine, updateSession, type GrocerySession } from "@homeup/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const admin = URL_ && KEY ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;
const DAY = "2026-12-01";

describe.skipIf(!admin)("the grocery costs of one day", () => {
  let userId = "";
  let groupId = "";
  const people = createClient(URL_ ?? "http://localhost", KEY ?? "none", { auth: { persistSession: false } });
  /** A grocery cost as the Assistant or a person adds it: no trip behind it. */
  const byHand = (name: string, amount: number) =>
    admin!.from("cost_items").insert({ group_id: groupId, name, category: "grocery_estimate", amount, cadence: "one_off", is_estimate: false, start_date: DAY, created_by: userId });
  const trip = async (total: number) => {
    const { data, error } = await admin!.from("grocery_sessions").insert({ group_id: groupId, session_date: DAY, summed_total_cents: total, tracking: "on" }).select("*").single();
    if (error) throw new Error(error.message);
    return data as GrocerySession;
  };
  const costs = async () => {
    const { data, error } = await admin!.from("cost_items").select("name, amount").eq("group_id", groupId).order("amount");
    if (error) throw new Error(error.message);
    return data.map((c) => [c.name.split(" ")[0], c.amount]);
  };

  beforeAll(async () => {
    const email = `groceries-${crypto.randomUUID()}@example.com`;
    const password = crypto.randomUUID();
    const { data, error } = await admin!.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw new Error(error.message);
    userId = data.user.id;
    const signedIn = await people.auth.signInWithPassword({ email, password });
    if (signedIn.error) throw new Error(signedIn.error.message);
  });
  afterAll(async () => {
    await admin!.auth.admin.deleteUser(userId);
  });

  beforeEach(async () => {
    groupId = crypto.randomUUID();
    const made = await admin!.from("groups").insert({ id: groupId, name: "Groceries", created_by: userId });
    if (made.error) throw new Error(made.error.message);
    const { data } = await admin!.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", userId);
    if (!data?.length) {
      const { error } = await admin!.from("group_members").insert({ group_id: groupId, user_id: userId, role: "owner" });
      if (error) throw new Error(error.message);
    }
  });

  it("a cost added by hand and the trip each keep their own amount, in either order", async () => {
    expect((await byHand("Butcher", 700)).error).toBeNull();
    const { saved } = await syncTripLine(people, await trip(1200), groupId, true);
    expect(saved).toBe(true);
    expect((await byHand("Bakery", 300)).error).toBeNull();
    expect(await costs()).toEqual([["Bakery", 300], ["Butcher", 700], ["Groceries", 1200]]);
  });

  // HOUP-1146
  it("a second shop goes on with the day's line, and only one device opens the trip again", async () => {
    const { session } = await syncTripLine(people, await trip(1900), groupId, true);
    const closed = await updateSession(people, session.id, { closed_at: new Date().toISOString() });
    const [one, two] = await Promise.all([reopenTrip(people, closed!), reopenTrip(people, closed!)]);
    const open = (one ?? two)!;
    expect([one, two].filter(Boolean)).toHaveLength(1);
    expect(open).toMatchObject({ carried_cents: 1900, summed_total_cents: 0, closed_at: null });
    const second = await updateSession(people, open.id, { summed_total_cents: 400 });
    await syncTripLine(people, second!, groupId, true);
    expect(await costs()).toEqual([["Groceries", 2300]]);
  });

  it("two trips can still not make two lines for one day", async () => {
    await syncTripLine(people, await trip(1200), groupId, true);
    const again = await admin!.from("cost_items").insert({ group_id: groupId, name: "Groceries", category: "grocery_estimate", amount: 5, cadence: "one_off", is_estimate: false, start_date: DAY, linked_section: "groceries", created_by: userId });
    expect(again.error?.code).toBe("23505");
  });
});
