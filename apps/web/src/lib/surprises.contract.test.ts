// A surprise stays a surprise, against a real Supabase database as two people
// of one home: the rule lives in triggers and row-level security
// (20261223162000_surprises_and_viewings.sql), so it holds for the app, an
// older app and the Assistant alike.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { buildGiftCost, buildGiftIdea, buildGiftWant, buildOccasion, type GiftIdea, type Occasion } from "@homeup/core";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const connect = () => createClient(URL_!, KEY!, { auth: { persistSession: false } });
const admin = URL_ && KEY ? connect() : null;

interface Person {
  id: string;
  db: SupabaseClient;
}

async function person(): Promise<Person> {
  const email = `gift-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await admin!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(error.message);
  const db = connect();
  const signedIn = await db.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw new Error(signedIn.error.message);
  return { id: data.user.id, db };
}

describe.skipIf(!admin)("a surprise in the database", () => {
  let ava: Person;
  let noa: Person;
  let lee: Person;
  let groupId = "";
  const today = "2026-12-23";

  const save = async (who: Person, table: string, row: object) => {
    const { error } = await who.db.from(table).upsert(row);
    if (error) throw new Error(`${table}: ${error.message}`);
  };
  const party = (over: Partial<Occasion> = {}): Occasion => ({
    ...buildOccasion({ id: crypto.randomUUID(), groupId, title: "Surprise party", kind: "other", date: "2027-01-30", hiddenFrom: [noa.id], createdBy: ava.id }),
    ...over,
  });
  /** An idea with its Shopper watch and Budget line, as an app that forgot the rule writes it: kept from nobody. */
  const addIdea = async (who: Person, occasion: Occasion): Promise<GiftIdea> => {
    const idea = buildGiftIdea({ id: crypto.randomUUID(), groupId, title: "Caterer for the surprise", occasionId: occasion.id, priceCents: 30000, hiddenFrom: [], createdBy: who.id });
    const want = buildGiftWant({ id: crypto.randomUUID(), idea, occasion, today, createdBy: who.id });
    const cost = buildGiftCost({ id: crypto.randomUUID(), idea, occasion, amountCents: 30000, today, createdBy: who.id });
    await save(who, "shopper_wants", want);
    await save(who, "cost_items", cost);
    const linked = { ...idea, shopper_want_id: want.id, cost_item_id: cost.id };
    await save(who, "gift_ideas", linked);
    return linked;
  };
  /** Every title of this household one person can read where a gift can show. */
  const sees = async (who: Person) => {
    const read = async (table: string, column: string) => {
      const { data, error } = await who.db.from(table).select(column).eq("group_id", groupId);
      if (error) throw new Error(error.message);
      return (data as unknown as Record<string, string>[]).map((r) => r[column]);
    };
    return { occasions: await read("occasions", "title"), ideas: await read("gift_ideas", "title"), wants: await read("shopper_wants", "title"), costs: await read("cost_items", "name") };
  };

  beforeAll(async () => {
    [ava, noa, lee] = await Promise.all([person(), person(), person()]);
  });
  const dropHome = async () => {
    if (groupId) await admin!.from("groups").delete().eq("id", groupId);
  };
  afterAll(async () => {
    await dropHome();
    for (const p of [ava, noa, lee]) await admin!.auth.admin.deleteUser(p.id);
  });

  beforeEach(async () => {
    await dropHome();
    groupId = crypto.randomUUID();
    const made = await admin!.from("groups").insert({ id: groupId, name: "Home", created_by: ava.id });
    if (made.error) throw new Error(made.error.message);
    const members = await admin!
      .from("group_members")
      .upsert([ava, noa, lee].map((p) => ({ group_id: groupId, user_id: p.id, role: p === ava ? "owner" : "member" })), { onConflict: "group_id,user_id", ignoreDuplicates: true });
    if (members.error) throw new Error(members.error.message);
  });

  it("keeps an idea from whoever its occasion is kept from, also when the app forgot", async () => {
    const occasion = party();
    await save(ava, "occasions", occasion);
    await save(ava, "gift_ideas", buildGiftIdea({ id: crypto.randomUUID(), groupId, title: "Caterer for the surprise", occasionId: occasion.id, hiddenFrom: [], createdBy: ava.id }));
    expect((await sees(noa)).ideas).toEqual([]);
    expect((await sees(lee)).ideas).toEqual(["Caterer for the surprise"]);
  });

  it("hides a new idea's Shopper watch and Costs line with it", async () => {
    const occasion = party();
    await save(ava, "occasions", occasion);
    await addIdea(ava, occasion);
    expect(await sees(noa)).toEqual({ occasions: [], ideas: [], wants: [], costs: ["Gift"] });
    expect(await sees(lee)).toMatchObject({ wants: ["Caterer for the surprise"], costs: ["Gift"] });
  });

  it("hides what is already there when the occasion is kept from someone later", async () => {
    const occasion = party({ hidden_from: [] });
    await save(ava, "occasions", occasion);
    await addIdea(ava, occasion);
    // Lee's own idea, kept from Ava: Ava's app can't see it, so it can't hide it from Noa.
    await save(lee, "gift_ideas", buildGiftIdea({ id: crypto.randomUUID(), groupId, title: "A band", occasionId: occasion.id, hiddenFrom: [ava.id], createdBy: lee.id }));
    // And Noa keeps an idea of their own.
    await save(noa, "gift_ideas", buildGiftIdea({ id: crypto.randomUUID(), groupId, title: "My own list", occasionId: occasion.id, hiddenFrom: [], createdBy: noa.id }));
    expect((await sees(noa)).ideas).toHaveLength(3);

    await save(ava, "occasions", { ...occasion, hidden_from: [noa.id] });
    expect(await sees(noa)).toEqual({ occasions: [], ideas: ["My own list"], wants: [], costs: ["Gift"] });
    expect(await sees(ava)).toMatchObject({ wants: ["Caterer for the surprise"], costs: ["Gift"] });
  });

  it("follows an idea moved under the surprise", async () => {
    const open = party({ title: "New year", hidden_from: [] });
    const occasion = party();
    await save(ava, "occasions", open);
    await save(ava, "occasions", occasion);
    const idea = await addIdea(ava, open);
    await save(ava, "gift_ideas", { ...idea, occasion_id: occasion.id });
    expect(await sees(noa)).toEqual({ occasions: ["New year"], ideas: [], wants: [], costs: ["Gift"] });
  });

  it("keeps the day a gift was bought, and drops it when it goes back (HOUP-1150)", async () => {
    const idea = buildGiftIdea({ id: crypto.randomUUID(), groupId, title: "Fig", occasionId: null, hiddenFrom: [], createdBy: ava.id });
    const day = async () => (await admin!.from("gift_ideas").select("settled_on").eq("id", idea.id).single()).data?.settled_on;
    await save(ava, "gift_ideas", idea);
    expect(await day()).toBeNull();
    await save(ava, "gift_ideas", { ...idea, status: "bought" });
    expect(await day()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await admin!.from("gift_ideas").update({ settled_on: "2026-01-05" }).eq("id", idea.id);
    // Booked after bought, and an older app that sends the whole row without the day.
    await save(ava, "gift_ideas", { ...idea, status: "booked" });
    expect(await day()).toBe("2026-01-05");
    await save(ava, "gift_ideas", { ...idea, status: "idea", settled_on: "2026-01-05" });
    expect(await day()).toBeNull();
  });
});
