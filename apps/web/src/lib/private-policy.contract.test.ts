// The insurance policy's line in Costs (HOUP-854), against a real Supabase
// database: the rule lives in a trigger, and devices send whole rows back, so
// only the database shows whether a stale phone makes a second line.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { createClient } from "@supabase/supabase-js";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const admin = URL_ && KEY ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;

describe.skipIf(!admin)("a policy's line in Costs", () => {
  let userId = "";
  let groupId = "";
  let policy: Record<string, unknown> = {};

  const save = async (change: Record<string, unknown>) => {
    const { data, error } = await admin!.from("insurance_policies").upsert({ ...policy, ...change }).select("*").single();
    if (error) throw new Error(error.message);
    policy = data;
  };
  const lines = async () => {
    const { data, error } = await admin!.from("cost_items").select("id, amount").eq("group_id", groupId).eq("deleted", false);
    if (error) throw new Error(error.message);
    return data;
  };

  beforeAll(async () => {
    const { data, error } = await admin!.auth.admin.createUser({ email: `policy-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), email_confirm: true });
    if (error) throw new Error(error.message);
    userId = data.user.id;
  });

  beforeEach(async () => {
    groupId = crypto.randomUUID();
    const { error } = await admin!.from("groups").insert({ id: groupId, name: "Policy", created_by: userId });
    if (error) throw new Error(error.message);
    policy = { id: crypto.randomUUID(), group_id: groupId, title: "Car", kind: "car", provider: "Zed", premium_cents: 1000, premium_period: "month", status: "active", in_costs: true, created_by: userId };
    await save({});
  });

  it("goes when the policy becomes Just me, and leaves nothing of it behind", async () => {
    const line = policy.cost_item_id as string;
    await save({ private: true });
    expect(await lines()).toEqual([]);
    const { data } = await admin!.from("cost_items").select("name, provider, amount").eq("id", line).single();
    expect(data).toEqual({ name: "Removed", provider: null, amount: 0 });
  });

  it("stays one line when a phone sends an old line id, or none", async () => {
    const old = policy.cost_item_id;
    await save({ private: true });
    await save({ private: false });
    expect(await lines()).toHaveLength(1);
    await save({ cost_item_id: old, notes: "from an old phone" });
    await save({ cost_item_id: null, notes: "from another" });
    expect(await lines()).toEqual([{ id: policy.cost_item_id, amount: 1000 }]);
  });

  it("stays deleted once a person deletes it in Costs", async () => {
    await admin!.from("cost_items").update({ deleted: true }).eq("id", policy.cost_item_id as string);
    await save({ notes: "edited" });
    expect(await lines()).toEqual([]);
  });

  it("goes too when the phone that makes it Just me has no line id", async () => {
    await save({ private: true, cost_item_id: null });
    expect(await lines()).toEqual([]);
  });

  it("stays deleted for a phone with no line id, and Just me empties it", async () => {
    const line = policy.cost_item_id as string;
    await admin!.from("cost_items").update({ deleted: true }).eq("id", line);
    await save({ cost_item_id: null });
    expect(await lines()).toEqual([]);
    await save({ private: true, cost_item_id: null });
    const { data } = await admin!.from("cost_items").select("name, amount").eq("id", line).single();
    expect(data).toEqual({ name: "Removed", amount: 0 });
  });

  it("gives way to a line the person already had, and never empties that one", async () => {
    const { data: mine, error } = await admin!.from("cost_items").insert({ group_id: groupId, name: "My own", category: "insurance", amount: 5, cadence: "monthly", created_by: userId }).select("id").single();
    if (error) throw new Error(error.message);
    await save({ cost_item_id: mine.id, cost_item_adopted: true });
    expect((await lines()).map((l) => l.id)).toEqual([mine.id]);
    await save({ private: true, cost_item_adopted: false });
    await save({ private: true, cost_item_adopted: false, cost_item_id: null });
    const { data } = await admin!.from("cost_items").select("name, deleted").eq("id", mine.id).single();
    expect(data).toEqual({ name: "My own", deleted: false });
  });

  const read = async () => {
    const { data, error } = await admin!.from("insurance_policies").select("*").eq("id", policy.id as string).single();
    if (error) throw new Error(error.message);
    policy = data;
  };
  const line = async () => {
    const { data, error } = await admin!.from("cost_items").select("start_date, cadence, deleted, archived, archived_on").eq("id", policy.cost_item_id as string).single();
    if (error) throw new Error(error.message);
    return data;
  };
  const deleteLine = (deleted: boolean) => admin!.from("cost_items").update({ deleted }).eq("id", policy.cost_item_id as string);

  it("turns the policy's switch off when it is deleted in Costs, and on again with Undo", async () => {
    const id = policy.cost_item_id;
    await deleteLine(true);
    await read();
    expect(policy.in_costs).toBe(false);
    await deleteLine(false);
    await read();
    expect(policy).toMatchObject({ in_costs: true, cost_item_id: id });
    expect(await line()).toMatchObject({ deleted: false, archived: false });
  });

  it("comes back as one fresh line when the switch is turned on after a delete", async () => {
    const id = policy.cost_item_id;
    await deleteLine(true);
    await read();
    await save({ in_costs: true });
    expect(policy).toMatchObject({ in_costs: true });
    expect(policy.cost_item_id).not.toBe(id);
    expect(await lines()).toEqual([{ id: policy.cost_item_id, amount: 1000 }]);
    // Off archives it, and a policy edit after that keeps it the only one.
    await save({ in_costs: false });
    // The database keeps the day, whoever archives a cost (HOUP-1148).
    expect(await line()).toMatchObject({ archived: true, archived_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    await save({ in_costs: true, notes: "again" });
    expect(await line()).toMatchObject({ archived: false, archived_on: null });
    expect(await lines()).toHaveLength(1);
    expect(await line()).toMatchObject({ archived: false });
  });

  it("comes back for a server that changes only the switch", async () => {
    await deleteLine(true);
    await admin!.from("insurance_policies").update({ in_costs: true }).eq("id", policy.id as string);
    await read();
    expect(await lines()).toEqual([{ id: policy.cost_item_id, amount: 1000 }]);
  });

  it("falls due on the policy's renewal day, and keeps its past years when the policy renews", async () => {
    policy = { ...policy, id: crypto.randomUUID(), cost_item_id: null, premium_period: "year", renews_on: "2030-03-06" };
    await save({});
    expect((await line()).start_date).toBe("2030-03-06");
    await save({ renews_on: "2030-05-20" });
    expect((await line()).start_date).toBe("2030-05-20");
    await save({ renews_on: "2031-05-20" });
    expect((await line()).start_date).toBe("2030-05-20");
    await save({ renews_on: "2032-02-29" });
    expect((await line()).start_date).toBe("2030-02-28");
  });

  it("takes the renewal day when the date is added later, or the policy turns yearly", async () => {
    policy = { ...policy, id: crypto.randomUUID(), cost_item_id: null, premium_period: "year", renews_on: null };
    await save({});
    const next = new Date();
    next.setUTCMonth(next.getUTCMonth() + 8, 15);
    const renews = next.toISOString().slice(0, 10);
    await save({ renews_on: renews });
    expect((await line()).start_date).toBe(renews);

    policy = { ...policy, id: crypto.randomUUID(), cost_item_id: null, premium_period: "month", renews_on: renews };
    await save({});
    await save({ premium_period: "year" });
    expect(await line()).toMatchObject({ cadence: "yearly", start_date: renews });
  });

  it("leaves a due day the person set in Costs alone on other edits", async () => {
    policy = { ...policy, id: crypto.randomUUID(), cost_item_id: null, premium_period: "year", renews_on: "2030-03-06" };
    await save({});
    await admin!.from("cost_items").update({ start_date: "2030-03-10" }).eq("id", policy.cost_item_id as string);
    await save({ notes: "edited", renews_on: "2031-03-06" });
    expect((await line()).start_date).toBe("2030-03-10");
  });

  it("stays off after Undo when the person had turned the switch off, at the price it had", async () => {
    await save({ in_costs: false });
    // They bring the line back by hand and give it their own price.
    await admin!.from("cost_items").update({ archived: false, amount: 700 }).eq("id", policy.cost_item_id as string);
    await deleteLine(true);
    await deleteLine(false);
    expect(await lines()).toEqual([{ id: policy.cost_item_id, amount: 700 }]);
    await read();
    expect(policy.in_costs).toBe(false);
  });

  describe("a renewal day that moves", () => {
    /** Days from today, in a year from this one, as YYYY-MM-DD. */
    const day = (days: number, years = 0) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + days);
      const month = d.getUTCMonth();
      d.setUTCFullYear(d.getUTCFullYear() + years);
      if (d.getUTCMonth() !== month) d.setUTCDate(0);
      return d.toISOString().slice(0, 10);
    };
    const moved = async (start: string, from: string | null, to: string) => {
      policy = { ...policy, id: crypto.randomUUID(), cost_item_id: null, premium_period: "year", renews_on: from };
      await save({});
      await admin!.from("cost_items").update({ start_date: start }).eq("id", policy.cost_item_id as string);
      await save({ renews_on: to });
      return (await line()).start_date;
    };

    it("keeps the payments already made when it moves a day earlier", async () => {
      expect(await moved(day(-100), day(-100, 1), day(-101, 1))).toBe(day(-101));
      expect(await moved(day(-100, -2), day(-100, 1), day(-101, 1))).toBe(day(-101, -2));
      expect(await moved(day(-100), null, day(-101, 1))).toBe(day(-101));
      // Paid today.
      expect(await moved(day(0), day(0, 1), day(-1, 1))).toBe(day(-1));
      expect(await moved(day(0, -1), day(0, 1), day(-1, 1))).toBe(day(-1, -1));
    });

    it("keeps as many when it moves to a day that is still to come this year", async () => {
      expect(await moved(day(-100), day(-100, 1), day(20))).toBe(day(20, -1));
      expect(await moved(day(-100, -1), day(-100, 1), day(20))).toBe(day(20, -2));
    });

    it("moves a payment that is still to come, and adds none before it", async () => {
      expect(await moved(day(0), day(0), day(1))).toBe(day(1));
      expect(await moved(day(30), day(30), day(20))).toBe(day(20));
      expect(await moved(day(-100), day(-100, 1), day(-90, 1))).toBe(day(-90));
    });
  });
});
