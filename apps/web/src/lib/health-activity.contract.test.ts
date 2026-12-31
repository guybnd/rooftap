// @vitest-environment node
//
// Workouts and daily totals are the person's own, and Disconnect leaves none of
// what came from the phone (HOUP-1226), against a real Supabase database: both
// live in policies, a trigger and a function, so only the database can say.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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

describe.skipIf(!URL_ || !KEY)("workouts and daily totals in the database", () => {
  let admin: SupabaseClient;
  let mum: Person;
  let dad: Person;
  const groupId = crypto.randomUUID();
  const run = { kind: "run", day: "2026-12-31", started_at: "2026-12-31T07:00:00Z", minutes: 31, distance_m: 5200, source: "health-connect" };

  const person = async (): Promise<Person> => {
    const email = `activity-${crypto.randomUUID()}@example.com`;
    const password = crypto.randomUUID();
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw new Error(error.message);
    const db = connect();
    const signedIn = await db.auth.signInWithPassword({ email, password });
    if (signedIn.error) throw new Error(signedIn.error.message);
    return { id: data.user.id, db };
  };
  const send = (who: Person, table: string, fields: Row) => must(who.db.from(table).upsert({ id: crypto.randomUUID(), group_id: groupId, user_id: who.id, ...fields }).select().single()) as Promise<Row>;
  const all = (table: string, who: SupabaseClient = admin) => must(who.from(table).select().eq("group_id", groupId)) as Promise<Row[]>;

  beforeAll(async () => {
    admin = connect();
    [mum, dad] = await Promise.all([person(), person()]);
    await must(admin.from("groups").insert({ id: groupId, name: "Home", created_by: mum.id }).select());
    await must(
      admin
        .from("group_members")
        .upsert([mum, dad].map((p, i) => ({ group_id: groupId, user_id: p.id, role: i === 0 ? "owner" : "member" })), { onConflict: "group_id,user_id", ignoreDuplicates: true })
        .select(),
    );
  });

  afterAll(async () => {
    await must(admin.from("groups").delete().eq("id", groupId).select());
    for (const p of [mum, dad]) await admin.auth.admin.deleteUser(p.id);
  });

  it("nobody else at home reads, changes, removes or adds one", async () => {
    const workout = await send(mum, "health_workouts", run);
    const day = await send(mum, "health_days", { day: "2026-12-31", steps: 8420, sleep_minutes: 430 });
    for (const [table, row] of [["health_workouts", workout], ["health_days", day]] as const) {
      expect(await all(table, mum.db)).toHaveLength(1);
      expect(await all(table, dad.db)).toEqual([]);
      expect(await must(dad.db.from(table).update({ deleted: true }).eq("id", row.id as string).select())).toEqual([]);
      expect(await must(dad.db.from(table).delete().eq("id", row.id as string).select())).toEqual([]);
      const forged = await dad.db.from(table).insert({ group_id: groupId, user_id: mum.id, day: "2026-12-30" });
      expect(forged.error).not.toBeNull();
    }
  });

  it("the same workout sent twice is one row", async () => {
    const id = crypto.randomUUID();
    await send(dad, "health_workouts", { ...run, id });
    await send(dad, "health_workouts", { ...run, id, minutes: 32 });
    expect((await all("health_workouts", dad.db)).map((r) => r.minutes)).toEqual([32]);
  });

  it("Disconnect leaves no number from the phone, keeps what was typed in, and touches nobody else", async () => {
    await send(mum, "health_workouts", { kind: "gym", day: "2026-12-29", minutes: 48 });
    await must(mum.db.rpc("health_disconnect").select());
    const mine = (await all("health_workouts")).filter((r) => r.user_id === mum.id);
    expect(mine.filter((r) => !r.deleted).map((r) => [r.kind, r.minutes])).toEqual([["gym", 48]]);
    expect(mine.filter((r) => r.deleted)).toEqual([expect.objectContaining({ kind: "other", minutes: 0, distance_m: null, started_at: null })]);
    expect((await all("health_days")).filter((r) => r.user_id === mum.id)).toEqual([expect.objectContaining({ deleted: true, steps: null, sleep_minutes: null })]);
    expect((await all("health_workouts", dad.db)).filter((r) => !r.deleted)).toHaveLength(1);
  });

  it("deleting the account removes them", async () => {
    const gone = await person();
    await must(admin.from("group_members").insert({ group_id: groupId, user_id: gone.id, role: "member" }).select());
    await send(gone, "health_workouts", run);
    await admin.auth.admin.deleteUser(gone.id);
    expect((await all("health_workouts")).filter((r) => r.user_id === gone.id)).toEqual([]);
  });
});
