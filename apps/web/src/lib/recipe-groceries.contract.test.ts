// A deleted recipe leaves its groceries on the list, without the link to it,
// against a real Supabase database: the rule is a trigger
// (20261223176000_deleted_recipe_leaves_groceries.sql), so it holds for the
// app, an older app and the Assistant alike.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { buildNeededGroceryItem } from "@homeup/core";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, it, describe } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const admin = URL_ && KEY ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;

describe.skipIf(!admin)("the groceries of a deleted recipe", () => {
  const groupId = crypto.randomUUID();
  let userId = "";
  const ok = async (work: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await work;
    if (error) throw new Error(error.message);
  };

  beforeAll(async () => {
    const { data, error } = await admin!.auth.admin.createUser({ email: `recipes-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), email_confirm: true });
    if (error) throw new Error(error.message);
    userId = data.user.id;
    await ok(admin!.from("groups").insert({ id: groupId, name: "Recipes", created_by: userId }));
  });
  afterAll(async () => {
    await admin!.auth.admin.deleteUser(userId);
  });

  it("stay on the list with their note, and only that recipe's lose the link", async () => {
    const [curry, pizza] = [crypto.randomUUID(), crypto.randomUUID()];
    await ok(admin!.from("recipes").insert([curry, pizza].map((id) => ({ id, group_id: groupId, title: id, created_by: userId }))));
    const need = (name: string, recipeSourceId: string) =>
      buildNeededGroceryItem({ groupId, createdBy: userId, name, recipeNote: `for ${name}`, recipeSourceId, quantity: null, unit: null });
    await ok(admin!.from("grocery_items").insert([need("coconut milk", curry), need("flour", pizza)]));

    await ok(admin!.from("recipes").update({ deleted: true }).eq("id", curry));

    const { data } = await admin!.from("grocery_items").select("name, status, deleted, recipe_note, recipe_source_id").eq("group_id", groupId).order("name");
    expect(data).toEqual([
      { name: "coconut milk", status: "needed", deleted: false, recipe_note: "for coconut milk", recipe_source_id: null },
      { name: "flour", status: "needed", deleted: false, recipe_note: "for flour", recipe_source_id: pizza },
    ]);
  });
});
