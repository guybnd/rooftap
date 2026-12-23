// Who set a watched item's target (HOUP-1151), against a real Supabase
// database: a trigger keeps it, so the apps only write `target_cents` and can
// not claim another person's alert or reset it.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const ANON = process.env.SYNC_CONTRACT_ANON_KEY ?? KEY;
const admin = URL_ && KEY ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;

describe.skipIf(!admin)("the owner of a price target", () => {
  const people: { id: string; db: SupabaseClient }[] = [];
  const id = crypto.randomUUID();
  const change = async (db: SupabaseClient, patch: Record<string, unknown>) => {
    const { data, error } = await db.from("shopper_wants").update(patch).eq("id", id).select("target_set_by, target_notified_cents").single();
    if (error) throw new Error(error.message);
    return data;
  };

  beforeAll(async () => {
    for (const name of ["one", "two"]) {
      const email = `price-${name}-${crypto.randomUUID()}@example.com`;
      const password = crypto.randomUUID();
      const { data, error } = await admin!.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw new Error(error.message);
      const db = createClient(URL_!, ANON!, { auth: { persistSession: false } });
      const signedIn = await db.auth.signInWithPassword({ email, password });
      if (signedIn.error) throw new Error(signedIn.error.message);
      people.push({ id: data.user.id, db });
    }
    const group = crypto.randomUUID();
    const steps = [
      await admin!.from("groups").insert({ id: group, name: "Prices", created_by: people[0].id }),
      await admin!.from("group_members").delete().in("user_id", people.map((p) => p.id)),
      await admin!.from("group_members").insert(people.map((p) => ({ group_id: group, user_id: p.id }))),
      await people[0].db.from("shopper_wants").insert({ id, group_id: group, title: "Headphones", target_cents: 30000, created_by: people[0].id }),
    ];
    for (const s of steps) if (s.error) throw new Error(s.error.message);
  });
  afterAll(async () => {
    for (const p of people) await admin!.auth.admin.deleteUser(p.id);
  });

  it("is whoever changed the target last", async () => {
    const { data } = await admin!.from("shopper_wants").select("target_set_by").eq("id", id).single();
    expect(data).toEqual({ target_set_by: people[0].id });
    expect(await change(people[1].db, { notes: "The black ones" })).toMatchObject({ target_set_by: people[0].id });
    expect(await change(people[1].db, { target_cents: 28000 })).toMatchObject({ target_set_by: people[1].id });
  });

  it("is not for the apps to write", async () => {
    await change(admin!, { target_notified_cents: 27900 });
    expect(await change(people[0].db, { target_set_by: people[0].id, target_notified_cents: null })).toEqual({
      target_set_by: people[1].id,
      target_notified_cents: 27900,
    });
  });

  it("counts a target the price already meets as told", async () => {
    await change(admin!, { best_cents: 24900 });
    expect(await change(people[0].db, { target_cents: 25500 })).toMatchObject({ target_notified_cents: 24900 });
    await change(admin!, { best_cents: 31000 });
  });

  it("starts over with a new target, and goes with it", async () => {
    expect(await change(people[0].db, { target_cents: 25000 })).toEqual({ target_set_by: people[0].id, target_notified_cents: null });
    // The Assistant writes as the server and names the person itself.
    expect(await change(admin!, { target_cents: 26000, target_set_by: people[1].id })).toMatchObject({ target_set_by: people[1].id });
    expect(await change(people[0].db, { target_cents: null })).toEqual({ target_set_by: null, target_notified_cents: null });
  });
});
