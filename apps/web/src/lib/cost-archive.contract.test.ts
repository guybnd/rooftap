// The day a cost was archived (HOUP-1148), against a real Supabase database:
// a trigger keeps it, so an older app, the Assistant and the insurance switch
// all get one while they only write `archived`.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const admin = URL_ && KEY ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;

describe.skipIf(!admin)("archiving a cost", () => {
  let userId = "";
  const id = crypto.randomUUID();
  const change = async (patch: Record<string, unknown>) => {
    const { data, error } = await admin!.from("cost_items").update(patch).eq("id", id).select("archived, archived_on").single();
    if (error) throw new Error(error.message);
    return data;
  };
  /** The date in a place far from UTC, so a day taken from the server's clock would show at most hours. */
  const dayIn = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  beforeAll(async () => {
    const { data, error } = await admin!.auth.admin.createUser({ email: `archive-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), email_confirm: true });
    if (error) throw new Error(error.message);
    userId = data.user.id;
    const group = crypto.randomUUID();
    const steps = [
      await admin!.from("groups").insert({ id: group, name: "Archive", created_by: userId }),
      await admin!.from("user_settings").upsert({ user_id: userId, timezone: "Pacific/Kiritimati" }),
      await admin!.from("cost_items").insert({ id, group_id: group, name: "Internet", category: "internet", amount: 7900, cadence: "monthly", is_estimate: false, created_by: userId }),
    ];
    for (const s of steps) if (s.error) throw new Error(s.error.message);
  });
  afterAll(async () => {
    await admin!.auth.admin.deleteUser(userId);
  });

  it("keeps the household's own day when the writer sends none", async () => {
    expect(await change({ archived: true })).toEqual({ archived: true, archived_on: dayIn("Pacific/Kiritimati") });
  });

  it("keeps that day through later edits", async () => {
    await change({ archived_on: "2026-11-05" });
    expect(await change({ amount: 8000 })).toEqual({ archived: true, archived_on: "2026-11-05" });
  });

  it("clears it when the cost comes back", async () => {
    expect(await change({ archived: false })).toEqual({ archived: false, archived_on: null });
  });

  it("keeps the day an app sends", async () => {
    expect(await change({ archived: true, archived_on: "2026-12-01" })).toEqual({ archived: true, archived_on: "2026-12-01" });
  });
});
