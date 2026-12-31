// @vitest-environment node
//
// Changing household against a real database: accepting an email invitation
// (merge or start fresh) and joining by invite link, as the person themselves.
// The rules are in supabase/migrations/20261223120000_join_household_moves_everything.sql.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts, whose workflow runs this too).
// Each test makes its own people and homes, and removes them.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const connect = () => createClient(URL_!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

type Row = Record<string, unknown>;
interface Person {
  id: string;
  /** The home the account was made with. */
  home: string;
  db: SupabaseClient;
}

let admin: SupabaseClient;
const people: string[] = [];
const id = () => crypto.randomUUID();

async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>, what = "query"): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}
const insert = (table: string, row: Row | Row[]) => must(admin.from(table).insert(row, { defaultToNull: false }), `insert ${table}`);
const rows = (table: string, column: string, value: string) => must(admin.from(table).select("*").eq(column, value), table) as Promise<Row[]>;
const byId = async (table: string, value: string) => (await rows(table, "id", value))[0];

async function person(): Promise<Person> {
  const email = `move-${id()}@example.com`;
  const password = id();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(error.message);
  people.push(data.user.id);
  const db = connect();
  const signIn = await db.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(signIn.error.message);
  const [mine] = await rows("group_members", "user_id", data.user.id);
  return { id: data.user.id, home: String(mine.group_id), db };
}

/** Puts someone in a home as well as their own (or, with `only`, instead of it). */
async function addMember(home: string, who: Person, only = true) {
  if (only) await must(admin.from("groups").delete().eq("id", who.home));
  await insert("group_members", { group_id: home, user_id: who.id, role: "member" });
}

async function accept(who: Person, inviter: Person, mode: "merge" | "abandon") {
  const invitation = id();
  await insert("group_invitations", { id: invitation, group_id: inviter.home, invited_by: inviter.id, invited_user_id: who.id });
  await must(who.db.rpc(`accept_invitation_${mode}`, { invitation_id: invitation }), mode);
  expect((await byId("group_invitations", invitation)).status).toBe("accepted");
}

async function join(who: Person, inviter: Person): Promise<unknown> {
  const link = (await must(inviter.db.rpc("household_invite_link", { p_group_id: inviter.home }), "link")) as { token: string }[];
  return must(who.db.rpc("join_household_by_invite", { p_token: link[0].token }), "join");
}

/** One row for every table that belongs to a home, parents first. */
function everything(g: string, u: string): [string, Row][] {
  const ids = Object.fromEntries(
    ["home", "agent", "item", "task", "cost", "doc", "folder", "list", "template", "recipe", "store", "policy", "contact", "place", "car", "scheme", "partner", "search", "pick", "want", "stream", "chat", "occasion", "wish", "secret", "secretList"].map((k) => [k, id()]),
  ) as Record<string, string>;
  const day = "2026-03-04";
  const at = "2026-03-04T10:00:00Z";
  return [
    ["agents", { id: ids.agent, group_id: g, user_id: u, name: "Agent", color: "#112233" }],
    ["apartments", { id: ids.home, group_id: g, user_id: u, address: "1 Old St", agent_id: ids.agent }],
    ["apartment_agents", { group_id: g, apartment_id: ids.home, agent_id: ids.agent }],
    ["apartment_comments", { group_id: g, apartment_id: ids.home, user_id: u, content: "Nice" }],
    ["appointments", { group_id: g, user_id: u, apartment_id: ids.home, scheduled_at: at }],
    ["checklist_items", { id: ids.item, group_id: g, user_id: u, label: "Light" }],
    ["checklist_responses", { group_id: g, apartment_id: ids.home, checklist_item_id: ids.item }],
    ["saved_searches", { group_id: g, created_by: u, name: "Search", url: "https://example.com" }],
    ["contacts", { id: ids.contact, group_id: g, name: "Plumber", created_by: u }],
    ["household_tasks", { id: ids.task, group_id: g, title: "To-do", assigned_to: u }],
    ["household_task_comments", { group_id: g, household_task_id: ids.task, user_id: u, content: "Soon" }],
    ["cost_items", { id: ids.cost, group_id: g, name: "Rent", category: "rent", amount: 50000, created_by: u }],
    ["places", { id: ids.place, group_id: g, name: "Flat", created_by: u }],
    ["place_rent_months", { group_id: g, place_id: ids.place, month: "2026-03-01", status: "in" }],
    ["cars", { id: ids.car, group_id: g, name: "Car", created_by: u }],
    ["contact_links", { group_id: g, contact_id: ids.contact, entity_type: "place", entity_id: ids.place }],
    ["asset_links", { group_id: g, asset_type: "place", asset_id: ids.place, entity_type: "cost_item", entity_id: ids.cost }],
    ["document_folders", { id: ids.folder, group_id: g, name: "Papers", created_by: u }],
    ["documents", { id: ids.doc, group_id: g, storage_path: `${g}/${ids.doc}/a.pdf`, filename: "a.pdf", uploaded_by: u, folder_id: ids.folder }],
    ["document_links", { group_id: g, document_id: ids.doc, entity_type: "household_task", entity_id: ids.task }],
    // Overdue, with its reminder deleted by hand: a move must not bring it back.
    ["insurance_policies", { id: ids.policy, group_id: g, title: "Home", premium_cents: 1200, renews_on: day, created_by: u, document_id: ids.doc }],
    ["insurance_policy_comments", { group_id: g, insurance_policy_id: ids.policy, user_id: u, content: "Called" }],
    ["care_jobs", { group_id: g, title: "Filter", next_due: day, created_by: u }],
    ["health_workouts", { group_id: g, user_id: u, kind: "run", day, minutes: 31 }],
    ["health_days", { group_id: g, user_id: u, day, steps: 8420 }],
    ["health_checks", { group_id: g, title: "Dentist", kind: "dentist", next_due: day, created_by: u }],
    ["events", { group_id: g, title: "Dentist", starts_at: at, created_by: u }],
    ["recipes", { id: ids.recipe, group_id: g, title: "Soup", created_by: u, photo_path: `${g}/${ids.recipe}/p.jpg` }],
    ["recipe_ingredients", { group_id: g, recipe_id: ids.recipe, name: "Water" }],
    ["recipe_staples", { group_id: g, name: "Salt" }],
    ["ingredient_aliases", { group_id: g, alias: "scallion", item_name: "Spring onion" }],
    ["meal_plan_entries", { group_id: g, date: day, recipe_id: ids.recipe }],
    ["cook_sessions", { group_id: g, user_id: u, recipe_id: ids.recipe }],
    ["grocery_aisles", { group_id: g, name: "Pet shop" }],
    ["grocery_item_library", { group_id: g, item_name: "Milk", typical_price_cents: 300 }],
    ["grocery_items", { group_id: g, name: "Milk", assigned_to: u }],
    ["grocery_sessions", { group_id: g, session_date: day, summed_total_cents: 900 }],
    ["checklists", { id: ids.list, group_id: g, title: "Trip" }],
    ["checklist_task_items", { group_id: g, checklist_id: ids.list, label: "Passport" }],
    // Just me, through its to-do and on its own.
    ["household_tasks", { id: ids.secret, group_id: g, title: "Ring", private: true, assigned_to: u, linked_checklist_id: ids.secretList }],
    ["checklists", { id: ids.secretList, group_id: g, title: "Ring", linked_task_id: ids.secret }],
    ["checklist_task_items", { group_id: g, checklist_id: ids.secretList, label: "Ask the size" }],
    ["checklists", { group_id: g, title: "Presents", private: true, private_to: u }],
    ["checklist_templates", { id: ids.template, group_id: g, title: "Packing" }],
    ["checklist_template_items", { group_id: g, template_id: ids.template, label: "Socks" }],
    ["setup_stores", { id: ids.store, group_id: g, name: "Shop", created_by: u }],
    ["setup_items", { group_id: g, name: "Sofa", store_id: ids.store, created_by: u, assigned_to: u }],
    ["reward_schemes", { id: ids.scheme, group_id: g, name: "Points", created_by: u }],
    ["reward_partners", { id: ids.partner, group_id: g, scheme_id: ids.scheme, name: "Cafe", brand_key: "cafe" }],
    ["reward_perks", { group_id: g, scheme_id: ids.scheme, partner_id: ids.partner, title: "Free cup" }],
    ["loyalty_cards", { group_id: g, name: "Card", number: "123", scheme_id: ids.scheme, created_by: u }],
    ["occasions", { id: ids.occasion, group_id: g, title: "Birthday", date: day, created_by: u }],
    ["wishlist_items", { id: ids.wish, group_id: g, user_id: u, title: "Book" }],
    ["shopper_searches", { id: ids.search, group_id: g, brief: {}, created_by: u }],
    ["shopper_wants", { id: ids.want, group_id: g, title: "Lamp", search_id: ids.search, created_by: u }],
    ["shopper_picks", { id: ids.pick, group_id: g, search_id: ids.search, want_id: ids.want, rank: 1, title: "Lamp", price_cents: 100, currency: "AUD", store: "Shop" }],
    ["shopper_scout_messages", { group_id: g, thread_id: ids.search, role: "user", pick_id: ids.pick }],
    ["shopper_offers", { group_id: g, want_id: ids.want, source_id: "s", store: "Shop", title: "Lamp", price_cents: 100, currency: "AUD" }],
    ["shopper_price_snapshots", { group_id: g, want_id: ids.want, source_id: "s", store: "Shop", price_cents: 100, currency: "AUD", captured_on: day }],
    ["gift_ideas", { group_id: g, title: "Scarf", occasion_id: ids.occasion, wishlist_item_id: ids.wish, created_by: u }],
    ["bin_streams", { id: ids.stream, group_id: g, name: "Red", weekday: 2, anchor_date: day }],
    ["bin_changes", { group_id: g, stream_id: ids.stream, on_date: day }],
    ["bin_plans", { group_id: g, rotation: [u] }],
    ["bank_accounts", { group_id: g, user_id: u, external_id: id(), name: "Spending" }],
    ["bank_transactions", { group_id: g, user_id: u, external_id: id(), description: "Shop", amount_cents: -100, occurred_at: at, cost_item_id: ids.cost, link_kind: "manual" }],
    ["bank_links", { group_id: g, cost_item_id: ids.cost, match: "landlord" }],
    ["bank_feed_settings", { group_id: g, user_id: u, share_mode: "none" }],
    ["up_bank_connections", { group_id: g, user_id: u, encrypted_token: "x", last4: "1234", share_mode: "none", shared: false }],
    ["assistant_conversations", { id: ids.chat, group_id: g, owner_id: u, kind: "chat", title: "Mine" }],
    ["assistant_messages", { group_id: g, conversation_id: ids.chat, user_id: u, role: "user", content: "Hi" }],
    ["assistant_reads", { group_id: g, conversation_id: ids.chat, user_id: u }],
    ["assistant_memories", { group_id: g, text: "Likes tea", owner_id: u }],
    ["assistant_telegram_links", { group_id: g, user_id: u, telegram_user_id: Math.floor(Math.random() * 1e12), conversation_id: ids.chat }],
    ["device_push_tokens", { group_id: g, user_id: u, expo_push_token: `t-${id()}`, platform: "android" }],
    ["push_subscriptions", { group_id: g, user_id: u, endpoint: `https://push.example.com/${id()}`, p256dh: "k", auth: "a" }],
    ["app_feedback", { group_id: g, user_id: u, message: "Hello" }],
    ["household_files_moved", { path: id(), group_id: g }],
  ];
}

/** What a person had, by table, without the columns a move changes (updated_by is who last touched a grocery item: them). */
async function snapshot(tables: string[], home: string): Promise<Record<string, Row[]>> {
  const out: Record<string, Row[]> = {};
  for (const table of tables) {
    const found = await rows(table, "group_id", home);
    out[table] = found
      .map((r) => ({ ...r, group_id: "home", updated_at: null, updated_by: null, moved_at: null }) as Row)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  return out;
}

describe.skipIf(!URL_ || !KEY)("changing household on a real database", () => {
  beforeAll(() => {
    admin = connect();
  });

  afterAll(async () => {
    for (const user of people) {
      await admin.rpc("prepare_account_deletion", { p_user: user });
      await admin.auth.admin.deleteUser(user);
    }
  });

  it("merge moves every table a home has, row for row, and closes the old home", async () => {
    const [me, host] = [await person(), await person()];
    const seeds = everything(me.home, me.id);
    for (const [table, row] of seeds) await insert(table, row);
    // The person deleted the reminders by hand.
    await must(admin.from("household_tasks").update({ deleted: true }).eq("group_id", me.home).not("template_key", "is", null));
    const tables = seeds.map(([t]) => t);
    const before = await snapshot(tables, me.home);
    expect(before.checklists.filter((l) => l.private && l.private_to === me.id)).toHaveLength(2);

    await accept(me, host, "merge");

    const after = await snapshot(tables, host.home);
    // The old home's folder is on the list of moved files now.
    after.household_files_moved = after.household_files_moved.filter((r) => r.path !== me.home);
    for (const table of tables) expect({ [table]: after[table] }).toEqual({ [table]: before[table] });
    expect(await rows("groups", "id", me.home)).toEqual([]);
    expect((await rows("group_members", "group_id", host.home)).map((m) => m.role).sort()).toEqual(["member", "owner"]);
    const listsOf = async (who: Person) => ((await must(who.db.from("checklists").select("title"))) as Row[]).map((l) => l.title).sort();
    expect([await listsOf(me), await listsOf(host)]).toEqual([["Presents", "Ring", "Trip"], ["Trip"]]);
  });

  it("the test above has a row for every table that moves", async () => {
    const all = (await must(admin.rpc("household_tables"), "household_tables")) as { tbl: string; moves: boolean }[];
    const seeded = new Set(everything(id(), id()).map(([t]) => t));
    expect(all.filter((t) => t.moves && !seeded.has(t.tbl)).map((t) => t.tbl)).toEqual([]);
    expect(all.length).toBeGreaterThan(70);
  });

  it("an invite link never empties a home: a contact, a car or a place makes it ask first", async () => {
    for (const [table, row] of [
      ["contacts", { name: "Doctor" }],
      ["cars", { name: "Car" }],
      ["places", { name: "Flat" }],
      ["insurance_policies", { title: "Health" }],
    ] as [string, Row][]) {
      const [me, host] = [await person(), await person()];
      const row_ = id();
      await insert(table, { id: row_, group_id: me.home, created_by: me.id, ...row });
      expect([table, await join(me, host)]).toEqual([table, "invited"]);
      expect((await byId(table, row_)).group_id).toBe(me.home);
      // Joined after all, from Settings.
      const [invitation] = await rows("group_invitations", "invited_user_id", me.id);
      await must(me.db.rpc("accept_invitation_merge", { invitation_id: invitation.id }));
      expect((await byId(table, row_)).group_id).toBe(host.home);
    }
  });

  it("joining by link from an empty home keeps notifications on", async () => {
    const [me, host] = [await person(), await person()];
    await insert("device_push_tokens", { group_id: me.home, user_id: me.id, expo_push_token: `t-${id()}`, platform: "android" });
    await insert("push_subscriptions", { group_id: me.home, user_id: me.id, endpoint: `https://push.example.com/${id()}`, p256dh: "k", auth: "a" });
    // The server's note of space held for an upload is not one of their things.
    await insert("document_upload_holds", { group_id: me.home, bytes: 10 });
    expect(await join(me, host)).toBe("joined");
    expect(await rows("document_upload_holds", "group_id", host.home)).toEqual([]);
    expect((await rows("device_push_tokens", "user_id", me.id)).map((r) => r.group_id)).toEqual([host.home]);
    expect((await rows("push_subscriptions", "user_id", me.id)).map((r) => r.group_id)).toEqual([host.home]);
    expect(await rows("groups", "id", me.home)).toEqual([]);
    expect(await join(me, host)).toBe("already_member");
  });

  it("start fresh deletes what was there, and keeps notifications on", async () => {
    const [me, host] = [await person(), await person()];
    const task = id();
    await insert("household_tasks", { id: task, group_id: me.home, title: "Old" });
    await insert("device_push_tokens", { group_id: me.home, user_id: me.id, expo_push_token: `t-${id()}`, platform: "ios" });
    await accept(me, host, "abandon");
    expect(await byId("household_tasks", task)).toBeUndefined();
    expect((await rows("device_push_tokens", "user_id", me.id)).map((r) => r.group_id)).toEqual([host.home]);
  });

  it.each(["merge", "abandon", "link"] as const)("leaving a shared home (%s) leaves its things and an owner, and takes the Just me rows", async (way) => {
    const [me, first, second, host] = [await person(), await person(), await person(), await person()];
    const home = me.home;
    await addMember(home, first);
    await addMember(home, second);
    const [shared, mine, theirs, policy, doc, forged, theirDoc, contact, folder, chat] = Array.from({ length: 10 }, id);
    await insert("contacts", { id: contact, group_id: home, name: "Lawyer", private: true, created_by: me.id });
    await insert("household_tasks", { id: shared, group_id: home, title: "Shared", assigned_to: me.id });
    await insert("household_tasks", { id: mine, group_id: home, title: "Mine", private: true, assigned_to: me.id, waiting_on_contact_id: contact });
    await insert("household_tasks", { id: theirs, group_id: home, title: "Theirs", private: true, assigned_to: first.id });
    await insert("household_task_comments", [
      { group_id: home, household_task_id: mine, user_id: me.id, content: "Note" },
      { group_id: home, household_task_id: shared, user_id: me.id, content: "Shared note" },
    ]);
    await insert("contact_links", { group_id: home, contact_id: contact, entity_type: "household_task", entity_id: mine });
    await insert("document_folders", { id: folder, group_id: home, name: "Papers", created_by: first.id });
    await insert("documents", [
      { id: doc, group_id: home, storage_path: `${home}/${doc}/mine.pdf`, filename: "mine.pdf", uploaded_by: me.id, private: true, folder_id: folder },
      { id: theirDoc, group_id: home, storage_path: `${home}/${theirDoc}/ours.pdf`, filename: "ours.pdf", uploaded_by: first.id },
      // Names someone else's file on a row of its own.
      { id: forged, group_id: home, storage_path: `${home}/${theirDoc}/ours.pdf`, filename: "x.pdf", uploaded_by: me.id, private: true },
    ]);
    // A Just me policy that took a line the household already had.
    const line = id();
    await insert("cost_items", { id: line, group_id: home, name: "Insurer", category: "insurance", amount: 1000, created_by: me.id });
    await insert("insurance_policies", { id: policy, group_id: home, title: "Life", private: true, created_by: me.id, premium_cents: 1000, cost_item_id: line, cost_item_adopted: true });
    // Lists: on the Just me to-do, on its own, someone else's, and shared. The shopping one logged a cost.
    const [ringList, ownList, theirList, sharedList, run, logged] = Array.from({ length: 6 }, id);
    await insert("cost_items", { id: logged, group_id: home, name: "Paper", category: "other", amount: 500, created_by: me.id });
    await insert("checklists", { id: ringList, group_id: home, title: "Mine", linked_task_id: mine });
    await must(admin.from("household_tasks").update({ linked_checklist_id: ringList }).eq("id", mine));
    await insert("checklists", { id: ownList, group_id: home, title: "Presents", type: "shopping", private: true, private_to: me.id, source_checklist_id: ringList });
    await insert("checklists", { id: theirList, group_id: home, title: "Theirs", linked_task_id: theirs });
    await insert("checklists", { id: sharedList, group_id: home, title: "Shared", linked_task_id: shared, created_by: me.id });
    await insert("checklists", { id: run, group_id: home, title: "Trip", source_checklist_id: sharedList });
    for (const list of [ringList, ownList, theirList, sharedList]) {
      await insert("checklist_task_items", { group_id: home, checklist_id: list, label: "Item", linked_cost_item_id: list === ownList ? logged : null });
    }
    const lists = async () => Object.fromEntries((await must(admin.from("checklists").select("*").in("id", [ringList, ownList, theirList, sharedList, run]), "lists") as Row[]).map((l) => [l.id, [l.private, l.private_to]]));
    const audience = { [ringList]: [true, me.id], [ownList]: [true, me.id], [theirList]: [true, first.id], [sharedList]: [false, null], [run]: [false, null] };
    expect(await lists()).toEqual(audience);
    await insert("assistant_conversations", { id: chat, group_id: home, owner_id: me.id, kind: "chat", title: "Mine" });
    await insert("assistant_messages", { group_id: home, conversation_id: chat, user_id: me.id, role: "user", content: "Hi", photos: [`${home}/2026-12-01/${me.id}-a.jpg`] });
    await insert("device_push_tokens", { group_id: home, user_id: me.id, expo_push_token: `t-${id()}`, platform: "ios" });

    if (way === "link") expect(await join(me, host)).toBe("joined");
    else await accept(me, host, way);

    // Shared things and other people's stay, and the longest-standing member owns it.
    const members = await rows("group_members", "group_id", home);
    expect(members.map((m) => [m.user_id, m.role]).sort()).toEqual([[first.id, "owner"], [second.id, "member"]].sort());
    for (const [table, row] of [["household_tasks", shared], ["household_tasks", theirs], ["documents", theirDoc], ["document_folders", folder], ["cost_items", line], ["cost_items", logged], ["checklists", theirList], ["checklists", sharedList], ["checklists", run]]) {
      expect([table, (await byId(table, row)).group_id]).toEqual([table, home]);
    }
    expect((await rows("household_task_comments", "household_task_id", shared))[0].group_id).toBe(home);

    // The person's own come along, with what hangs on them.
    for (const [table, row] of [["household_tasks", mine], ["contacts", contact], ["documents", doc], ["insurance_policies", policy], ["assistant_conversations", chat], ["checklists", ringList], ["checklists", ownList]]) {
      expect([table, (await byId(table, row)).group_id]).toEqual([table, host.home]);
    }
    // Each list is for whom it was, with its items and its to-do.
    expect(await lists()).toEqual(audience);
    for (const [list, g] of [[ringList, host.home], [ownList, host.home], [theirList, home], [sharedList, home]]) {
      expect((await rows("checklist_task_items", "checklist_id", list)).map((i) => [i.label, i.group_id])).toEqual([["Item", g]]);
    }
    expect((await byId("household_tasks", mine)).linked_checklist_id).toBe(ringList);
    expect([(await byId("checklists", ringList)).linked_task_id, (await byId("checklists", ownList)).source_checklist_id, (await byId("checklists", run)).source_checklist_id]).toEqual([mine, ringList, sharedList]);
    const sees = async (who: Person, list: string) => ((await must(who.db.from("checklists").select("id, checklist_task_items(id)").eq("id", list))) as unknown as { checklist_task_items: Row[] }[]).map((l) => l.checklist_task_items.length);
    expect([await sees(me, ringList), await sees(me, ownList), await sees(host, ringList), await sees(host, ownList), await sees(first, theirList), await sees(second, theirList)]).toEqual([[1], [1], [], [], [1], []]);
    // The cost it logged is a shared line: unticking the item can't reach back for it.
    expect((await rows("checklist_task_items", "checklist_id", ownList))[0].linked_cost_item_id).toBeNull();
    expect((await byId("household_tasks", mine)).waiting_on_contact_id).toBe(contact);
    expect((await rows("household_task_comments", "household_task_id", mine))[0].group_id).toBe(host.home);
    expect((await rows("contact_links", "contact_id", contact))[0].group_id).toBe(host.home);
    expect((await rows("assistant_messages", "conversation_id", chat))[0].group_id).toBe(host.home);
    expect((await rows("device_push_tokens", "user_id", me.id))[0].group_id).toBe(host.home);
    // Nothing points back into the home they left, or makes a shared line there or here.
    expect((await byId("documents", doc)).folder_id).toBeNull();
    expect(await byId("insurance_policies", policy)).toMatchObject({ cost_item_id: null, cost_item_adopted: false, in_costs: true });
    expect(await rows("cost_items", "group_id", host.home)).toEqual([]);

    // Files: theirs opens from the new home, and a forged row takes nobody's.
    const where = (path: string) => must(admin.rpc("storage_file_household", { p_name: path }));
    expect(await where(`${home}/${doc}/mine.pdf`)).toBe(host.home);
    expect(await where(`${home}/2026-12-01/${me.id}-a.jpg`)).toBe(host.home);
    expect(await where(`${home}/${theirDoc}/ours.pdf`)).toBe(home);
  });

  it("puts together what each home may hold once, and loses no money, file or folder", async () => {
    const [me, host] = [await person(), await person()];
    const names = ["store", "line", "trip", "folder", "sub", "doc", "recipe"] as const;
    const mk = () => Object.fromEntries(names.map((n) => [n, id()])) as Record<(typeof names)[number], string>;
    const [a, b] = [mk(), mk()];
    for (const [who, k, n] of [[me, a, 1], [host, b, 2]] as [Person, typeof a, number][]) {
      const g = who.home;
      await insert("grocery_aisles", [{ group_id: g, name: "Fruit", color: `c${n}` }, { group_id: g, name: `Aisle ${n}` }]);
      await insert("grocery_item_library", { group_id: g, item_name: "Milk", ...(n === 1 ? { typical_price_cents: 250, shelf_life_days: 9 } : { shelf_life_days: 5 }) });
      await insert("setup_stores", { id: k.store, group_id: g, name: "Ikea", created_by: who.id, ...(n === 1 ? { url: "https://ikea.example" } : { address: "2 Main St" }) });
      await insert("setup_items", { group_id: g, name: `Chair ${n}`, store_id: k.store, created_by: who.id });
      await insert("cost_items", { id: k.line, group_id: g, name: "Groceries", category: "grocery_estimate", cadence: "one_off", is_estimate: false, amount: n * 1000, start_date: "2026-12-01", linked_section: "groceries", created_by: who.id });
      // Another cost of that day that somebody added by hand.
      await insert("cost_items", { group_id: g, name: `Butcher ${n}`, category: "grocery_estimate", cadence: "one_off", is_estimate: false, amount: n * 70, start_date: "2026-12-01", created_by: who.id });
      await insert("cost_documents", { cost_item_id: k.line, storage_path: `${g}/grocery-receipts/${n}.jpg`, filename: "receipt", doc_type: "receipt", uploaded_by: who.id });
      await insert("grocery_sessions", { id: k.trip, group_id: g, session_date: "2026-12-01", summed_total_cents: n * 1000, receipt_path: `${g}/grocery-receipts/${n}.jpg`, cost_item_id: k.line });
      await insert("cost_items", { group_id: g, name: `Netflix ${n}`, category: "subscription", amount: 100, bank_payee_key: "netflix", bank_source: "up", created_by: who.id });
      await insert("document_folders", { id: k.folder, group_id: g, name: n === 1 ? "insurance " : "Insurance", created_by: who.id });
      await insert("document_folders", { id: k.sub, group_id: g, name: "Car", parent_id: k.folder, created_by: who.id });
      await insert("documents", { id: k.doc, group_id: g, storage_path: `${g}/${k.doc}/f.pdf`, filename: `f${n}.pdf`, uploaded_by: who.id, folder_id: k.sub });
      await insert("bin_plans", { group_id: g, remind_at: `1${n}:00` });
      await insert("bin_streams", { group_id: g, name: `Bin ${n}`, weekday: n, anchor_date: "2026-12-01" });
      await insert("recipe_staples", { group_id: g, name: "Rice", staple: n === 2 });
      const template = id();
      await insert("checklist_templates", { id: template, group_id: g, title: "Pre-Flight", template_key: "pre_flight" });
      await insert("checklist_template_items", { group_id: g, template_id: template, label: "Passports" });
      const thread = id();
      await insert("assistant_conversations", { id: thread, group_id: g, kind: "household", title: "Household", pinned: true });
      await insert("assistant_messages", { group_id: g, conversation_id: thread, user_id: who.id, role: "user", content: `Said in home ${n}` });
    }
    await insert("assistant_telegram_links", { group_id: me.home, user_id: me.id, telegram_user_id: Math.floor(Math.random() * 1e12) });
    // Alone, a Just me row with nobody named on it was still only theirs.
    const nobody = id();
    await insert("household_tasks", { id: nobody, group_id: me.home, title: "Surprise", private: true });
    await insert("up_bank_connections", { user_id: me.id, group_id: me.home, encrypted_token: "x", last4: "1234", share_mode: "all", shared: true });

    await accept(me, host, "merge");
    const g = host.home;
    const live = async (table: string) => (await rows(table, "group_id", g)).filter((r) => !r.deleted);

    expect((await live("grocery_aisles")).map((r) => [r.name, r.color]).filter(([n]) => n === "Fruit")).toEqual([["Fruit", "c2"]]);
    expect((await live("grocery_aisles")).map((r) => r.name).sort()).toEqual(["Aisle 1", "Aisle 2", "Fruit"]);
    expect(await live("grocery_item_library")).toMatchObject([{ item_name: "Milk", shelf_life_days: 5, typical_price_cents: 250 }]);
    expect(await live("setup_stores")).toMatchObject([{ id: b.store, url: "https://ikea.example", address: "2 Main St" }]);
    expect((await live("setup_items")).map((r) => [r.name, r.store_id]).sort()).toEqual([["Chair 1", b.store], ["Chair 2", b.store]]);

    const lines = await live("cost_items");
    expect(lines.filter((r) => r.category === "grocery_estimate").map((r) => [r.name, r.amount]).sort()).toEqual([["Butcher 1", 70], ["Butcher 2", 140], ["Groceries", 3000]]);
    expect(await byId("cost_items", b.line)).toMatchObject({ amount: 3000, deleted: false });
    expect(lines.filter((r) => r.category === "subscription").map((r) => [r.name, r.bank_payee_key]).sort()).toEqual([["Netflix 1", null], ["Netflix 2", "netflix"]]);
    expect(await live("grocery_sessions")).toMatchObject([{ id: b.trip, summed_total_cents: 3000, override_total_cents: null, receipt_path: `${g}/grocery-receipts/2.jpg`, cost_item_id: b.line }]);
    expect((await rows("cost_documents", "cost_item_id", b.line)).map((r) => [r.storage_path, r.doc_type]).sort()).toEqual(
      [[`${me.home}/grocery-receipts/1.jpg`, "other"], [`${g}/grocery-receipts/2.jpg`, "receipt"]].sort(),
    );

    expect((await live("document_folders")).map((r) => [r.id, r.parent_id]).sort()).toEqual([[b.folder, null], [b.sub, b.folder]].sort());
    expect((await live("documents")).map((r) => [r.filename, r.folder_id]).sort()).toEqual([["f1.pdf", b.sub], ["f2.pdf", b.sub]]);

    // The new home's bins, staples and starter checklists stand.
    expect((await live("bin_plans")).map((r) => r.remind_at)).toEqual(["12:00"]);
    expect((await live("bin_streams")).map((r) => r.name)).toEqual(["Bin 2"]);
    expect((await live("recipe_staples")).map((r) => r.staple)).toEqual([true]);
    expect(await live("checklist_templates")).toHaveLength(1);

    // The chat from living alone is the person's own now; the shared one is untouched.
    const chats = await live("assistant_conversations");
    expect(chats.map((c) => [c.kind, c.owner_id, c.title]).sort()).toEqual([["chat", me.id, "My Group"], ["household", null, "Household"]]);
    const own = chats.find((c) => c.owner_id === me.id)!;
    expect((await rows("assistant_telegram_links", "user_id", me.id))[0]).toMatchObject({ group_id: g, conversation_id: own.id });
    expect((await rows("assistant_messages", "conversation_id", String(own.id))).map((m) => m.content)).toEqual(["Said in home 1"]);
    // Nothing private opens up to the new home.
    expect(((await must(host.db.from("household_tasks").select("id").eq("id", nobody))) as Row[]).length).toBe(0);
    expect((await byId("household_tasks", nobody)).assigned_to).toBe(me.id);
    expect((await rows("up_bank_connections", "user_id", me.id))[0]).toMatchObject({ group_id: g, share_mode: "none", shared: false });
  });

  it("shopping totals that were typed in or closed still add up", async () => {
    const [me, host] = [await person(), await person()];
    await insert("grocery_sessions", { group_id: me.home, session_date: "2026-12-02", summed_total_cents: 500, override_total_cents: 800, closed_at: "2026-12-02T10:00:00Z" });
    await insert("grocery_sessions", { group_id: host.home, session_date: "2026-12-02", summed_total_cents: 100 });
    await accept(me, host, "merge");
    expect(await rows("grocery_sessions", "group_id", host.home)).toMatchObject([{ summed_total_cents: 600, override_total_cents: 900, closed_at: null }]);
  });

  it("what the day's earlier shops came to moves too", async () => {
    const [me, host] = [await person(), await person()];
    await insert("grocery_sessions", { group_id: me.home, session_date: "2026-12-02", carried_cents: 1900, summed_total_cents: 400 });
    await insert("grocery_sessions", { group_id: me.home, session_date: "2026-12-03", carried_cents: 1900, summed_total_cents: 400, closed_at: "2026-12-03T10:00:00Z" });
    await insert("grocery_sessions", { group_id: host.home, session_date: "2026-12-02", carried_cents: 1000, summed_total_cents: 100 });
    await insert("grocery_sessions", { group_id: host.home, session_date: "2026-12-03", carried_cents: 1000, summed_total_cents: 100 });
    await accept(me, host, "merge");
    const trips = (await rows("grocery_sessions", "group_id", host.home)).sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)));
    expect(trips).toMatchObject([
      { carried_cents: 2900, summed_total_cents: 500, override_total_cents: null },
      // One still open, one done: the day's total is written down.
      { override_total_cents: 3400 },
    ]);
  });

  it("already in the household: the role stays, and a leftover home still merges", async () => {
    const [me, host] = [await person(), await person()];
    await addMember(host.home, me, false);
    await must(admin.from("group_members").update({ role: "owner" }).eq("group_id", host.home).eq("user_id", me.id));
    const task = id();
    await insert("household_tasks", { id: task, group_id: me.home, title: "Left behind" });
    await accept(me, host, "merge");
    expect((await rows("group_members", "user_id", me.id)).map((m) => [m.group_id, m.role])).toEqual([[host.home, "owner"]]);
    expect((await byId("household_tasks", task)).group_id).toBe(host.home);
  });

  it("already in the household: starting fresh with a leftover home keeps notifications on", async () => {
    const [me, host] = [await person(), await person()];
    await addMember(host.home, me, false);
    await insert("device_push_tokens", { group_id: me.home, user_id: me.id, expo_push_token: `t-${id()}`, platform: "ios" });
    await accept(me, host, "abandon");
    expect((await rows("device_push_tokens", "user_id", me.id)).map((r) => r.group_id)).toEqual([host.home]);
  });

  it("deleting an account hands the home on and takes the person's Just me lists and devices with it", async () => {
    const [me, first] = [await person(), await person()];
    await addMember(me.home, first);
    const [list, task] = [id(), id()];
    await insert("household_tasks", { id: task, group_id: me.home, title: "Ring", private: true, assigned_to: me.id });
    await insert("checklists", { id: list, group_id: me.home, title: "Ring", linked_task_id: task });
    await insert("device_push_tokens", { group_id: me.home, user_id: me.id, expo_push_token: `t-${id()}`, platform: "ios" });
    await insert("device_push_tokens", { group_id: me.home, user_id: first.id, expo_push_token: `t-${id()}`, platform: "ios" });
    expect(await must(admin.rpc("prepare_account_deletion", { p_user: me.id }))).toEqual([]);
    expect((await admin.auth.admin.deleteUser(me.id)).error).toBeNull();
    expect((await rows("group_members", "group_id", me.home)).map((m) => [m.user_id, m.role])).toEqual([[first.id, "owner"]]);
    expect([await byId("checklists", list), await byId("household_tasks", task)]).toEqual([undefined, undefined]);
    expect((await rows("device_push_tokens", "group_id", me.home)).map((r) => r.user_id)).toEqual([first.id]);
  });

  it("a visitor of the demo can't join another home, and nothing of the demo home moves", async () => {
    const [demo, host] = [await person(), await person()];
    const contact = id();
    await insert("contacts", { id: contact, group_id: demo.home, name: "Doctor", created_by: demo.id });
    const invitation = id();
    await insert("group_invitations", { id: invitation, group_id: host.home, invited_by: host.id, invited_user_id: demo.id });
    expect((await admin.auth.admin.updateUserById(demo.id, { app_metadata: { demo_password: "x" } })).error).toBeNull();
    for (const mode of ["merge", "abandon"]) expect((await demo.db.rpc(`accept_invitation_${mode}`, { invitation_id: invitation })).error?.code).toBe("42501");
    expect((await byId("contacts", contact)).group_id).toBe(demo.home);
    expect((await rows("group_members", "user_id", demo.id)).map((m) => m.group_id)).toEqual([demo.home]);
  });

  it("moves once more: files from the first home open from the third", async () => {
    const [me, second, third] = [await person(), await person(), await person()];
    const path = `${me.home}/${id()}/a.pdf`;
    await insert("documents", { group_id: me.home, storage_path: path, filename: "a.pdf", uploaded_by: me.id });
    await accept(me, second, "merge");
    expect(await must(me.db.rpc("in_storage_file_household", { p_name: path }))).toBe(true);
    expect(await must(third.db.rpc("in_storage_file_household", { p_name: path }))).toBe(false);
    await must(admin.from("group_members").delete().eq("user_id", me.id));
    await accept(second, third, "merge");
    expect(await must(third.db.rpc("in_storage_file_household", { p_name: path }))).toBe(true);
    expect(await must(me.db.rpc("in_storage_file_household", { p_name: path }))).toBe(false);
  });

  it("a home never loses its last owner, however they leave", async () => {
    const [me, first, second] = [await person(), await person(), await person()];
    await addMember(me.home, first);
    await addMember(me.home, second);
    await must(admin.from("group_members").delete().eq("group_id", me.home).eq("user_id", me.id));
    expect((await rows("group_members", "group_id", me.home)).map((m) => [m.user_id, m.role]).sort()).toEqual([[first.id, "owner"], [second.id, "member"]].sort());
  });

  it("two people leaving the same home at once never leave its things to nobody", async () => {
    const [me, other, host] = [await person(), await person(), await person()];
    const home = me.home;
    await addMember(home, other);
    const task = id();
    await insert("household_tasks", { id: task, group_id: home, title: "Ours" });
    const link = (await must(host.db.rpc("household_invite_link", { p_group_id: host.home }))) as { token: string }[];
    const invites = [id(), id()];
    await insert("group_invitations", [me, other].map((p, i) => ({ id: invites[i], group_id: host.home, invited_by: host.id, invited_user_id: p.id })));
    expect(link[0].token).toMatch(/^[0-9a-f]{32}$/);
    await Promise.all([
      must(me.db.rpc("accept_invitation_merge", { invitation_id: invites[0] })),
      must(other.db.rpc("accept_invitation_merge", { invitation_id: invites[1] })),
    ]);
    expect((await byId("household_tasks", task)).group_id).toBe(host.home);
    expect(await rows("groups", "id", home)).toEqual([]);
  });

  it("tells the person what they leave before they choose, and nobody else's", async () => {
    const me = await person();
    await insert("household_tasks", [{ group_id: me.home, title: "One" }, { group_id: me.home, title: "Gone", deleted: true }]);
    const recipe = id();
    await insert("recipes", { id: recipe, group_id: me.home, title: "Soup" });
    await insert("recipe_ingredients", { group_id: me.home, recipe_id: recipe, name: "Water" });
    expect(await must(me.db.rpc("household_move_plan"))).toEqual([{ household: "My Group", shared: false, things: 2, other_currency: false }]);
  });

  it("a file someone took along never goes back to the home it came from", async () => {
    const [me, first, host, last] = [await person(), await person(), await person(), await person()];
    const home = first.home;
    await addMember(home, me);
    const doc = id();
    const path = `${home}/${doc}/payslip.pdf`;
    await insert("documents", { id: doc, group_id: home, storage_path: path, filename: "payslip.pdf", uploaded_by: me.id, private: true });
    const opens = (who: Person) => must(who.db.rpc("in_storage_file_household", { p_name: path }));
    await accept(me, host, "merge");
    expect([await opens(me), await opens(first)]).toEqual([true, false]);
    // Alone in that home, and then starting fresh: it is deleted, and the file with it.
    await must(admin.from("group_members").delete().eq("group_id", host.home).eq("user_id", host.id));
    await accept(me, last, "abandon");
    expect(await rows("groups", "id", host.home)).toEqual([]);
    expect([await opens(me), await opens(first), await opens(last)]).toEqual([false, false, false]);
    expect(await must(admin.rpc("storage_file_household", { p_name: path }))).toBeNull();
    // What stayed in that home still opens there.
    expect(await must(first.db.rpc("in_storage_file_household", { p_name: `${home}/${id()}/ours.pdf` }))).toBe(true);
  });

  it.each(["leaves", "is removed"] as const)("someone who %s and later deletes their account takes nothing shared with them", async (how) => {
    const [me, first, host] = [await person(), await person(), await person()];
    const home = first.home;
    await addMember(home, me);
    const [line, doc, mine, folder, sub, agent, apartment, item, theirs, note] = Array.from({ length: 10 }, id);
    await insert("cost_items", { id: line, group_id: home, name: "Rent", category: "rent", amount: 100, created_by: me.id });
    await insert("cost_documents", { cost_item_id: line, storage_path: `${home}/r.pdf`, filename: "r.pdf", doc_type: "bill", uploaded_by: me.id });
    await insert("documents", [
      { id: doc, group_id: home, storage_path: `${home}/${doc}/a.pdf`, filename: "a.pdf", uploaded_by: me.id },
      { id: mine, group_id: home, storage_path: `${home}/${mine}/b.pdf`, filename: "b.pdf", uploaded_by: me.id, private: true },
    ]);
    await insert("document_folders", { id: folder, group_id: home, name: "Papers", created_by: me.id });
    await insert("document_folders", { id: sub, group_id: home, name: "Theirs", parent_id: folder, created_by: first.id });
    await insert("agents", { id: agent, group_id: home, user_id: me.id, name: "Agent", color: "#112233" });
    await insert("apartments", { id: apartment, group_id: home, user_id: me.id, address: "1 St", agent_id: agent });
    await insert("setup_items", [
      { id: item, group_id: home, name: "Sofa", created_by: me.id },
      { id: theirs, group_id: home, name: "Surprise", created_by: me.id, private: true, assigned_to: first.id },
    ]);
    await insert("household_tasks", { id: note, group_id: home, title: "Bins", assigned_to: first.id });
    await insert("household_task_comments", { group_id: home, household_task_id: note, user_id: me.id, content: "Mine to say" });

    if (how === "leaves") await accept(me, host, "merge");
    else await must(first.db.from("group_members").delete().eq("group_id", home).eq("user_id", me.id));

    const authors = async () => [
      (await byId("cost_items", line))?.created_by, (await rows("cost_documents", "cost_item_id", line))[0]?.uploaded_by, (await byId("documents", doc))?.uploaded_by,
      (await byId("document_folders", folder))?.created_by, (await byId("document_folders", sub))?.created_by, (await byId("agents", agent))?.user_id,
      (await byId("apartments", apartment))?.user_id, (await byId("setup_items", item))?.created_by, (await byId("setup_items", theirs))?.created_by,
    ];
    expect(await authors()).toEqual(Array(9).fill(first.id));
    expect(await byId("setup_items", theirs)).toMatchObject({ private: true, assigned_to: first.id });
    // Their own words and their Just me file stay under their name.
    expect((await rows("household_task_comments", "household_task_id", note))[0].user_id).toBe(me.id);
    expect((await byId("documents", mine)).uploaded_by).toBe(me.id);
    // A row from before this rule, still under their name.
    const old = id();
    await insert("cost_items", { id: old, group_id: home, name: "Old", category: "rent", amount: 1, created_by: me.id });

    await must(admin.rpc("prepare_account_deletion", { p_user: me.id }));
    expect((await admin.auth.admin.deleteUser(me.id)).error).toBeNull();
    expect(await authors()).toEqual(Array(9).fill(first.id));
    expect((await byId("cost_items", old)).created_by).toBe(first.id);
    expect(await byId("documents", mine)).toBeUndefined();
  });

  it("a person still can't change who uploaded a file", async () => {
    const [me, first] = [await person(), await person()];
    await addMember(first.home, me);
    const [doc, line, receipt] = [id(), id(), id()];
    await insert("documents", { id: doc, group_id: first.home, storage_path: `${first.home}/${doc}/a.pdf`, filename: "a.pdf", uploaded_by: first.id });
    await insert("cost_items", { id: line, group_id: first.home, name: "Rent", category: "rent", amount: 100, created_by: first.id });
    await insert("cost_documents", { id: receipt, cost_item_id: line, storage_path: `${first.home}/r.pdf`, filename: "r.pdf", doc_type: "bill", uploaded_by: first.id });
    await must(me.db.from("documents").update({ uploaded_by: me.id }).eq("id", doc));
    expect((await byId("documents", doc)).uploaded_by).toBe(first.id);
    // Nor take it for themselves that way, in an edit or by saving it as new.
    expect((await me.db.from("documents").update({ uploaded_by: me.id, private: true }).eq("id", doc)).error?.code).toBe("42501");
    expect((await me.db.from("documents").upsert({ ...(await byId("documents", doc)), uploaded_by: me.id, private: true })).error?.code).toBe("42501");
    expect(await byId("documents", doc)).toMatchObject({ uploaded_by: first.id, private: false });
    expect((await me.db.from("cost_documents").update({ uploaded_by: me.id }).eq("id", receipt)).error?.code).toBe("42501");
  });

  it("an edit a housemate made offline is saved after the author left, and after their account is gone", async () => {
    const [me, first, second] = [await person(), await person(), await person()];
    const home = first.home;
    await addMember(home, me);
    await addMember(home, second);
    for (const [table, row] of everything(home, me.id)) await insert(table, row);
    const authored = (await must(admin.rpc("household_authors"), "household_authors")) as { tbl: string; author: string }[];
    expect(authored.map((a) => a.tbl)).toEqual(expect.arrayContaining(["documents", "cost_items", "document_folders", "setup_items"]));
    // What the housemate's device still holds of each row, with the old author on it. A table that fails here lacks its a_author_stays trigger.
    await must(admin.from("setup_items").update({ assigned_to: null }).eq("group_id", home));
    const held = await Promise.all(authored.map(async (a) => ({ ...a, row: (await rows(a.tbl, a.author, me.id))[0] })));
    const save = async (title: string) => {
      const out: Row[] = [];
      for (const { tbl, author, row } of held) {
        const change = tbl === "documents" ? { title } : {};
        const { error } = await second.db.from(tbl).upsert({ ...row, ...change });
        const patched = await second.db.from(tbl).update({ [author]: me.id, ...change }).eq("id", row.id);
        const now = await byId(tbl, String(row.id));
        out.push({ tbl, error: error?.message ?? null, patched: patched.error?.message ?? null, author: now?.[author], ...(tbl === "documents" && { title: now?.title }) });
      }
      return out;
    };
    const saved = (title: string) => held.map(({ tbl }) => ({ tbl, error: null, patched: null, author: first.id, ...(tbl === "documents" && { title }) }));

    await must(first.db.from("group_members").delete().eq("group_id", home).eq("user_id", me.id));
    expect(await save("After they left")).toEqual(saved("After they left"));
    await must(admin.rpc("prepare_account_deletion", { p_user: me.id }));
    expect((await admin.auth.admin.deleteUser(me.id)).error).toBeNull();
    expect(await save("After the account went")).toEqual(saved("After the account went"));
  });

  it("leaving a shared home keeps the person's bank feed, no longer shared", async () => {
    const [me, first, host] = [await person(), await person(), await person()];
    const home = first.home;
    await addMember(home, me);
    const line = id();
    await insert("cost_items", { id: line, group_id: home, name: "Rent", category: "rent", amount: 100, created_by: first.id });
    await insert("up_bank_connections", { user_id: me.id, group_id: home, encrypted_token: "x", last4: "1234", share_mode: "all", shared: true });
    await insert("bank_feed_settings", { user_id: me.id, group_id: home, share_mode: "joint" });
    for (const who of [me, first]) {
      await insert("bank_accounts", { group_id: home, user_id: who.id, external_id: id(), name: "Spending" });
      await insert("bank_transactions", { group_id: home, user_id: who.id, external_id: id(), description: "Rent", amount_cents: -100, occurred_at: "2026-12-01T10:00:00Z", cost_item_id: line, link_kind: "manual" });
    }
    await accept(me, host, "merge");
    const g = host.home;
    expect(await rows("up_bank_connections", "user_id", me.id)).toMatchObject([{ group_id: g, share_mode: "none", shared: false, encrypted_token: "x" }]);
    expect(await rows("bank_feed_settings", "user_id", me.id)).toMatchObject([{ group_id: g, share_mode: "none" }]);
    expect(await rows("bank_accounts", "user_id", me.id)).toMatchObject([{ group_id: g }]);
    expect(await rows("bank_transactions", "user_id", me.id)).toMatchObject([{ group_id: g, cost_item_id: null, link_kind: null }]);
    expect(await rows("bank_transactions", "group_id", home)).toMatchObject([{ user_id: first.id, cost_item_id: line, link_kind: "manual" }]);
  });

  it("surprises kept from everyone who stays come along, and stay a secret", async () => {
    const [me, first, second, host] = [await person(), await person(), await person(), await person()];
    const home = first.home;
    await addMember(home, me);
    await addMember(home, second);
    const all = [first.id, second.id];
    const [ring, shared, hers, occasion, search, run, pick, want, offer] = Array.from({ length: 9 }, id);
    await insert("occasions", { id: occasion, group_id: home, title: "Party", date: "2027-01-01", hidden_from: all, created_by: me.id });
    await insert("shopper_searches", { id: search, group_id: home, brief: {}, hidden_from: all, created_by: me.id });
    await insert("shopper_searches", { id: run, group_id: home, brief: {}, hidden_from: all, thread_id: search });
    await insert("shopper_picks", { id: pick, group_id: home, search_id: run, rank: 1, title: "Ring", price_cents: 100, currency: "AUD", store: "Shop" });
    await insert("shopper_wants", { id: want, group_id: home, title: "Bike", hidden_from: all, created_by: me.id });
    await insert("shopper_offers", { id: offer, group_id: home, want_id: want, source_id: "s", store: "Shop", title: "Bike", price_cents: 100, currency: "AUD" });
    await insert("gift_ideas", [
      { id: ring, group_id: home, title: "Ring", occasion_id: occasion, for_user_id: first.id, hidden_from: all, created_by: me.id },
      { id: shared, group_id: home, title: "Scarf", for_user_id: first.id, hidden_from: [first.id], created_by: me.id },
      { id: hers, group_id: home, title: "Hat", hidden_from: [first.id, me.id], created_by: second.id },
    ]);
    await accept(me, host, "merge");
    const where = async (table: string, row: string) => (await byId(table, row)).group_id;
    for (const [table, row] of [["gift_ideas", ring], ["occasions", occasion], ["shopper_searches", search], ["shopper_searches", run], ["shopper_picks", pick], ["shopper_wants", want], ["shopper_offers", offer]]) {
      expect([table, await where(table, row)]).toEqual([table, host.home]);
    }
    expect([await where("gift_ideas", shared), await where("gift_ideas", hers)]).toEqual([home, home]);
    expect((await byId("gift_ideas", ring)).occasion_id).toBe(occasion);
    const sees = async (who: Person) => ((await must(who.db.from("gift_ideas").select("title"))) as Row[]).map((r) => r.title).sort();
    expect([await sees(me), await sees(host), await sees(first), await sees(second)]).toEqual([["Ring"], [], [], ["Hat", "Scarf"]]);
    // A follow-up search came along with the one it belongs to, and is kept from the same people.
    for (const table of ["shopper_searches", "shopper_picks"]) expect(await must(host.db.from(table).select("id"))).toEqual([]);
  });

  it("a surprise from a home of one stays a secret from the people in the new home", async () => {
    const [me, gone, host, housemate] = [await person(), await person(), await person(), await person()];
    await addMember(me.home, gone);
    await addMember(host.home, housemate);
    const [mine, theirs, open, occasion, search, run, pick, want, offer, seen] = Array.from({ length: 10 }, id);
    const from = { group_id: me.home, hidden_from: [gone.id], created_by: me.id };
    await insert("occasions", { id: occasion, title: "Party", date: "2027-01-01", ...from });
    await insert("shopper_searches", { id: search, brief: {}, ...from });
    await insert("shopper_searches", { id: run, brief: {}, thread_id: search, group_id: me.home, hidden_from: [gone.id] });
    await insert("shopper_picks", { id: pick, group_id: me.home, search_id: run, rank: 1, title: "Ring", price_cents: 100, currency: "AUD", store: "Shop" });
    await insert("shopper_wants", { id: want, title: "Bike", ...from });
    await insert("shopper_offers", { id: offer, group_id: me.home, want_id: want, source_id: "s", store: "Shop", title: "Bike", price_cents: 100, currency: "AUD" });
    await insert("gift_ideas", { id: mine, title: "Ring", ...from });
    // What the one who left was keeping from me, and an idea kept from nobody.
    await insert("gift_ideas", { id: theirs, group_id: me.home, title: "Hat", hidden_from: [me.id], created_by: gone.id });
    await insert("gift_ideas", { id: open, group_id: me.home, title: "Scarf", created_by: me.id });
    await insert("gift_ideas", { id: seen, group_id: host.home, title: "Mug", hidden_from: [housemate.id], created_by: host.id });
    await must(admin.from("group_members").delete().eq("group_id", me.home).eq("user_id", gone.id));
    await accept(me, host, "merge");

    const tables = ["gift_ideas", "occasions", "shopper_searches", "shopper_picks", "shopper_wants", "shopper_offers"];
    const sees = async (who: Person) => (await Promise.all(tables.map(async (t) => (await must(who.db.from(t).select("id"), t)) as Row[]))).flat().map((r) => r.id).sort();
    expect(await sees(host)).toEqual([open, seen].sort());
    expect(await sees(housemate)).toEqual([open]);
    expect(await sees(me)).toEqual([mine, open, seen, occasion, search, run, pick, want, offer].sort());
    const kept = async (row: string) => ((await byId("gift_ideas", row)).hidden_from as string[]).slice().sort();
    expect([await kept(mine), await kept(open), await kept(seen)]).toEqual([[gone.id, host.id, housemate.id].sort(), [], [housemate.id]]);
    // Whoever kept something from me gets it back in their next home.
    const next = id();
    await must(gone.db.from("groups").insert({ id: next, name: "Next", created_by: gone.id }));
    await must(gone.db.from("group_members").insert({ group_id: next, user_id: gone.id, role: "owner" }));
    expect((await byId("gift_ideas", theirs)).group_id).toBe(next);
  });

  it("the home's address and lease fill only what the new home left empty, and count as a thing", async () => {
    const [me, host, other] = [await person(), await person(), await person()];
    const lease = { home_move_in_date: "2026-01-01", lease_end_date: "2027-05-01", lease_notice_days: 30 };
    const flat = id();
    await insert("apartments", { id: flat, group_id: me.home, user_id: me.id, address: "1 Old St" });
    await must(admin.from("groups").update({ ...lease, home_address: "1 Old St", home_lat: 1, home_lng: 2, chosen_apartment_id: flat, currency: "GBP" }).eq("id", me.home));
    await must(admin.from("groups").update({ lease_end_date: "2028-01-01" }).eq("id", host.home));
    await accept(me, host, "merge");
    expect(await byId("groups", host.home)).toMatchObject({ ...lease, lease_end_date: "2028-01-01", home_address: "1 Old St", home_lat: 1, home_lng: 2, chosen_apartment_id: flat, currency: null });

    // Only an address: still asked first, and an address of its own stands whole.
    const alone = await person();
    await must(admin.from("groups").update({ home_address: "9 Mine St", home_lat: 9, home_lng: 9 }).eq("id", alone.home));
    await must(admin.from("groups").update({ home_address: "5 Host St" }).eq("id", other.home));
    expect(await must(alone.db.rpc("household_move_plan"))).toMatchObject([{ things: 1 }]);
    expect(await join(alone, other)).toBe("invited");
    const [invitation] = await rows("group_invitations", "invited_user_id", alone.id);
    await must(alone.db.rpc("accept_invitation_merge", { invitation_id: invitation.id }));
    expect(await byId("groups", other.home)).toMatchObject({ home_address: "5 Host St", home_lat: null, home_lng: null });
  });

  it("someone who was removed gets their Just me things back in the next home, joined or made", async () => {
    const [me, first] = [await person(), await person()];
    const home = first.home;
    await addMember(home, me);
    const [task, doc, chat, idea, shared] = Array.from({ length: 5 }, id);
    const path = `${home}/${doc}/mine.pdf`;
    await insert("household_tasks", [
      { id: task, group_id: home, title: "Mine", private: true, assigned_to: me.id },
      { id: shared, group_id: home, title: "Ours", assigned_to: me.id },
    ]);
    await insert("household_task_comments", { group_id: home, household_task_id: task, user_id: me.id, content: "Note" });
    await insert("documents", { id: doc, group_id: home, storage_path: path, filename: "mine.pdf", uploaded_by: me.id, private: true });
    await insert("assistant_conversations", { id: chat, group_id: home, owner_id: me.id, kind: "chat", title: "Mine" });
    await insert("gift_ideas", { id: idea, group_id: home, title: "Ring", hidden_from: [first.id], created_by: me.id });
    await must(first.db.from("group_members").delete().eq("group_id", home).eq("user_id", me.id));
    const mine = async () => [(await byId("household_tasks", task)).group_id, (await rows("household_task_comments", "household_task_id", task))[0].group_id, (await byId("documents", doc)).group_id, (await byId("assistant_conversations", chat)).group_id, (await byId("gift_ideas", idea)).group_id];
    expect(await mine()).toEqual(Array(5).fill(home));

    // Makes a home of their own, as the app does.
    const made = id();
    await must(me.db.from("groups").insert({ id: made, name: "Mine", created_by: me.id }));
    await must(me.db.from("group_members").insert({ group_id: made, user_id: me.id, role: "owner" }));
    expect(await mine()).toEqual(Array(5).fill(made));
    expect((await byId("household_tasks", shared)).group_id).toBe(home);
    expect(((await must(me.db.from("household_tasks").select("title"))) as Row[]).map((r) => r.title)).toEqual(["Mine"]);
    expect([await must(me.db.rpc("in_storage_file_household", { p_name: path })), await must(first.db.rpc("in_storage_file_household", { p_name: path }))]).toEqual([true, false]);
  });

  it("someone removed from one of their homes finds their Just me things in the one they still have", async () => {
    const [me, first, second, older] = [await person(), await person(), await person(), await person()];
    const home = first.home;
    await addMember(older.home, me);
    await addMember(second.home, me, false);
    await addMember(home, me, false);
    const [task, idea, shared] = [id(), id(), id()];
    await insert("household_tasks", [
      { id: task, group_id: home, title: "Mine", private: true, assigned_to: me.id },
      { id: shared, group_id: home, title: "Ours", assigned_to: me.id },
    ]);
    await insert("gift_ideas", { id: idea, group_id: home, title: "Ring", hidden_from: [first.id], created_by: me.id });
    await must(first.db.from("group_members").delete().eq("group_id", home).eq("user_id", me.id));
    // The home they joined last, of the two that are left.
    expect([(await byId("household_tasks", task)).group_id, (await byId("household_tasks", shared)).group_id]).toEqual([second.home, home]);
    expect(await byId("gift_ideas", idea)).toMatchObject({ group_id: second.home, hidden_from: expect.arrayContaining([first.id, second.id]) });
    expect(((await must(me.db.from("household_tasks").select("title"))) as Row[]).map((r) => r.title)).toEqual(["Mine"]);
  });

  it("deleting a home or an account moves nothing out of it", async () => {
    const [me, first, second] = [await person(), await person(), await person()];
    await addMember(first.home, me, false);
    await addMember(second.home, me, false);
    const [inDeleted, inShared, idea] = [id(), id(), id()];
    await insert("household_tasks", [
      { id: inDeleted, group_id: me.home, title: "Old", private: true, assigned_to: me.id },
      { id: inShared, group_id: first.home, title: "Mine", private: true, assigned_to: me.id },
    ]);
    await insert("gift_ideas", { id: idea, group_id: first.home, title: "Ring", hidden_from: [first.id], created_by: me.id });
    await must(admin.from("groups").delete().eq("id", me.home));
    expect(await byId("household_tasks", inDeleted)).toBeUndefined();

    expect(await must(admin.rpc("prepare_account_deletion", { p_user: me.id }))).toEqual([]);
    expect([(await byId("household_tasks", inShared)).group_id, (await byId("gift_ideas", idea)).group_id]).toEqual([first.home, first.home]);
    expect(await rows("group_members", "user_id", me.id)).toEqual([]);
    expect((await admin.auth.admin.deleteUser(me.id)).error).toBeNull();
    expect(await byId("household_tasks", inShared)).toBeUndefined();
  });

  it("a policy made Just me leaves no cost line counting in the home its person leaves", async () => {
    const [me, first, host] = [await person(), await person(), await person()];
    const home = first.home;
    await addMember(home, me);
    const policy = id();
    await insert("insurance_policies", { id: policy, group_id: home, title: "Life", premium_cents: 5000, created_by: me.id });
    expect((await rows("cost_items", "group_id", home)).map((l) => [l.name, l.deleted])).toEqual([["Life", false]]);
    await must(me.db.from("insurance_policies").update({ private: true }).eq("id", policy));
    await accept(me, host, "merge");
    expect((await rows("cost_items", "group_id", home)).filter((l) => !l.deleted || l.name === "Life")).toEqual([]);
    expect(await byId("insurance_policies", policy)).toMatchObject({ group_id: host.home, cost_item_id: null, in_costs: true });
  });

  it.each(["merge", "leave"] as const)("a policy keeps its currency in a home that uses another one (%s)", async (way) => {
    const [me, first, host] = [await person(), await person(), await person()];
    const from = way === "merge" ? me.home : first.home;
    if (way === "leave") await addMember(from, me);
    await must(admin.from("groups").update({ currency: "GBP" }).eq("id", from));
    const [policy, own] = [id(), id()];
    await insert("insurance_policies", [
      { id: policy, group_id: from, title: "UK", premium_cents: 5000, premium_period: "month", private: way === "leave", created_by: me.id },
      { id: own, group_id: from, title: "Euro", premium_cents: 700, currency: "EUR", private: true, created_by: me.id },
    ]);
    const invitation = id();
    await insert("group_invitations", { id: invitation, group_id: host.home, invited_by: host.id, invited_user_id: me.id });
    const differs = async (who: Person, p_invitation?: string) => ((await must(who.db.rpc("household_move_plan", { p_invitation }))) as Row[])[0].other_currency;
    expect([await differs(me, invitation), await differs(me), await differs(host, invitation)]).toEqual([true, false, false]);
    await must(me.db.rpc("accept_invitation_merge", { invitation_id: invitation }));
    expect(await byId("insurance_policies", policy)).toMatchObject({ group_id: host.home, currency: "GBP", premium_cents: 5000, costs_cents: way === "merge" ? 5000 : null });
    expect(await byId("insurance_policies", own)).toMatchObject({ group_id: host.home, currency: "EUR", costs_cents: null });
    if (way === "leave") return;
    // Its line keeps its number, also after the policy is edited.
    const line = async () => (await rows("cost_items", "group_id", host.home)).map((l) => [l.name, l.amount, l.archived, l.price_changes]);
    expect(await line()).toEqual([["UK", 5000, false, []]]);
    await must(me.db.from("insurance_policies").update({ notes: "Called them" }).eq("id", policy));
    expect(await line()).toEqual([["UK", 5000, false, []]]);
  });

  const membersOf = async (home: string) => (await rows("group_members", "group_id", home)).map((m) => `${m.user_id} ${m.role}`).sort();

  it("a member leaves for a home of their own, with their Just me things and the same tiles", async () => {
    const [owner, me] = [await person(), await person()];
    await addMember(owner.home, me);
    await must(admin.from("groups").update({ region: "IL", currency: "ILS", home_address: "1 Shared St" }).eq("id", owner.home));
    await insert("group_modules", { group_id: owner.home, module_id: "cars", enabled: true });
    const [shared, mine, doc] = [id(), id(), id()];
    await insert("household_tasks", [
      { id: shared, group_id: owner.home, title: "Shared", assigned_to: me.id },
      { id: mine, group_id: owner.home, title: "Mine", private: true, assigned_to: me.id },
    ]);
    const path = `${owner.home}/${doc}/mine.pdf`;
    await insert("documents", { id: doc, group_id: owner.home, storage_path: path, filename: "mine.pdf", uploaded_by: me.id, private: true });
    for (const who of [me, owner]) {
      await insert("health_workouts", { group_id: owner.home, user_id: who.id, kind: "run", day: "2026-12-31", minutes: 31 });
      await insert("health_days", { group_id: owner.home, user_id: who.id, day: "2026-12-31", steps: 8420 });
    }
    await insert("contacts", { group_id: owner.home, name: "Plumber", created_by: me.id });
    await insert("device_push_tokens", { group_id: owner.home, user_id: me.id, expo_push_token: `t-${id()}`, platform: "ios" });

    const fresh = (await must(me.db.rpc("leave_household", { p_name: "  Ava's home " }), "leave")) as string;

    expect(await membersOf(fresh)).toEqual([`${me.id} owner`]);
    expect(await membersOf(owner.home)).toEqual([`${owner.id} owner`]);
    expect(await byId("groups", fresh)).toMatchObject({ name: "Ava's home", region: "IL", currency: "ILS", home_address: null, created_by: me.id });
    expect((await rows("group_modules", "group_id", fresh)).map((m) => [m.module_id, m.enabled])).toEqual([["cars", true]]);
    expect([(await byId("household_tasks", mine)).group_id, (await byId("household_tasks", shared)).group_id]).toEqual([fresh, owner.home]);
    expect((await rows("contacts", "group_id", owner.home)).map((c) => c.name)).toEqual(["Plumber"]);
    for (const table of ["health_workouts", "health_days"])
      expect([(await rows(table, "group_id", fresh)).map((r) => r.user_id), (await rows(table, "group_id", owner.home)).map((r) => r.user_id)], table).toEqual([[me.id], [owner.id]]);
    const opens = (who: Person) => must(who.db.rpc("in_storage_file_household", { p_name: path }));
    expect([await opens(me), await opens(owner)]).toEqual([true, false]);
    expect((await rows("device_push_tokens", "user_id", me.id)).map((r) => r.group_id)).toEqual([fresh]);
    // The person sees one home, and nothing of the old one.
    expect(((await must(me.db.from("groups").select("id"))) as Row[]).map((g) => g.id)).toEqual([fresh]);
  });

  it("an owner hands the home over first, and then can leave", async () => {
    const [me, next, third] = [await person(), await person(), await person()];
    await addMember(me.home, next);
    await addMember(me.home, third);
    expect((await me.db.rpc("leave_household")).error?.message).toBe("owner_must_hand_over");
    await must(me.db.rpc("make_household_owner", { p_user: next.id }), "hand over");
    expect(await membersOf(me.home)).toEqual([`${me.id} member`, `${next.id} owner`, `${third.id} member`].sort());
    // Not the owner any more.
    expect((await me.db.rpc("make_household_owner", { p_user: third.id })).error?.code).toBe("42501");
    await must(me.db.rpc("leave_household"), "leave");
    expect(await membersOf(me.home)).toEqual([`${next.id} owner`, `${third.id} member`].sort());
  });

  it("ends the home's invite link when somebody leaves or is removed", async () => {
    const [me, next, removed] = [await person(), await person(), await person()];
    await addMember(me.home, next);
    await addMember(me.home, removed);
    const link = async (who: Person) => ((await must(who.db.rpc("household_invite_link", { p_group_id: me.home }), "link")) as { token: string }[])[0].token;
    const first = await link(me);
    await must(me.db.from("group_members").delete().eq("group_id", me.home).eq("user_id", removed.id), "remove");
    expect((await removed.db.rpc("join_household_by_invite", { p_token: first })).error?.message).toBe("invite_not_found");
    const second = await link(me);
    await must(me.db.rpc("make_household_owner", { p_user: next.id }), "hand over");
    expect(await rows("household_invite_links", "token", second)).toHaveLength(1);
    await must(me.db.rpc("leave_household"), "leave");
    expect((await me.db.rpc("join_household_by_invite", { p_token: second })).error?.message).toBe("invite_not_found");
  });

  it("refuses to hand a home to a stranger, by a member, or by nobody", async () => {
    const [owner, member, stranger] = [await person(), await person(), await person()];
    await addMember(owner.home, member);
    const before = await membersOf(owner.home);
    for (const [who, to] of [[owner, stranger], [owner, owner], [member, member], [member, owner], [stranger, member]]) {
      expect((await who.db.rpc("make_household_owner", { p_user: to.id })).error?.code).toBe("42501");
    }
    const anon = connect();
    expect((await anon.rpc("make_household_owner", { p_user: member.id })).error).not.toBeNull();
    expect((await anon.rpc("leave_household")).error).not.toBeNull();
    expect(await membersOf(owner.home)).toEqual(before);
  });

  it("someone who lives alone has nothing to leave, and keeps everything", async () => {
    const me = await person();
    const task = id();
    await insert("household_tasks", { id: task, group_id: me.home, title: "Mine" });
    expect((await me.db.rpc("leave_household")).error?.message).toBe("nobody_else_here");
    expect((await byId("household_tasks", task)).group_id).toBe(me.home);
    expect(await membersOf(me.home)).toEqual([`${me.id} owner`]);
  });

  it("a visitor of the demo can neither leave its home nor hand it over", async () => {
    const [demo, other] = [await person(), await person()];
    await addMember(demo.home, other);
    for (const who of [demo, other]) expect((await admin.auth.admin.updateUserById(who.id, { app_metadata: { demo_password: "x" } })).error).toBeNull();
    const before = await membersOf(demo.home);
    expect((await demo.db.rpc("make_household_owner", { p_user: other.id })).error?.code).toBe("42501");
    expect((await other.db.rpc("leave_household")).error?.code).toBe("42501");
    expect(await membersOf(demo.home)).toEqual(before);
  });

  it("handing over to someone who leaves at the same moment still leaves one owner", async () => {
    for (let i = 0; i < 5; i++) {
      const [me, other, third] = [await person(), await person(), await person()];
      await addMember(me.home, other);
      await addMember(me.home, third);
      await Promise.all([me.db.rpc("make_household_owner", { p_user: other.id }), other.db.rpc("leave_household")]);
      expect((await rows("group_members", "group_id", me.home)).filter((m) => m.role === "owner")).toHaveLength(1);
    }
  });

  it("the moving functions can't be called by a person", async () => {
    const [me, host] = [await person(), await person()];
    for (const [fn, args] of [
      ["enter_household", { p_user: me.id, p_to: host.home, p_keep: true }],
      ["move_household", { p_user: host.id, p_from: host.home, p_to: me.home }],
      ["move_just_me", { p_user: host.id, p_from: host.home, p_to: me.home }],
      ["accept_household_invitation", { p_invitation: id(), p_keep: true }],
      ["storage_file_household", { p_name: `${host.home}/a` }],
      ["household_things", { p_group_id: host.home }],
      ["household_takes_devices", { p_user: host.id, p_to: me.home }],
      ["household_takes_push", { p_rows: [id()], p_to: me.home }],
      ["household_collects_own", { p_user: host.id, p_to: me.home }],
      ["household_hands_over", { p_group: host.home, p_user: host.id }],
      ["household_hands_over_left", { p_user: host.id }],
      ["household_authors", {}],
      ["household_repoint", { p_table: "cost_items", p_old: id(), p_new: id() }],
    ] as [string, Row][]) {
      const { error } = await me.db.rpc(fn, args);
      expect([fn, error?.code]).toEqual([fn, "42501"]);
    }
    const files = await me.db.from("household_files_moved").insert({ path: host.home, group_id: me.home });
    expect(files.error?.code).toBe("42501");
  });
});
