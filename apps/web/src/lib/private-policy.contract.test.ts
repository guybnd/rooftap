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
});
