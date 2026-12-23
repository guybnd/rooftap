// A checklist on a Just me to-do (HOUP-1085), against a real Supabase database
// as two people of one home: the rule lives in triggers and row-level
// security, and a list and its to-do reach the server in either order.
//
// Skipped unless SYNC_CONTRACT_SUPABASE_URL and SYNC_CONTRACT_SERVICE_KEY name
// a local Supabase with the migrations applied (see
// legend/create-group-store.contract.test.ts). CI's "sync contract" job runs it.
import { buildChecklist, buildChecklistItem, buildLinkedTask, cloneRun, linkNewChecklistToTask, type Checklist, type ChecklistTaskItem, type HouseholdTask } from "@homeup/core";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const URL_ = process.env.SYNC_CONTRACT_SUPABASE_URL;
const KEY = process.env.SYNC_CONTRACT_SERVICE_KEY;
const connect = () => createClient(URL_!, KEY!, { auth: { persistSession: false } });
const admin = URL_ && KEY ? connect() : null;

interface Person {
  id: string;
  db: SupabaseClient;
}

async function person(): Promise<Person> {
  const email = `list-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await admin!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(error.message);
  const db = connect();
  const signedIn = await db.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw new Error(signedIn.error.message);
  return { id: data.user.id, db };
}

describe.skipIf(!admin)("a checklist on a Just me to-do", () => {
  let ann: Person;
  let ben: Person;
  let groupId = "";

  /** What the synced stores do: the whole row, upserted as that person. */
  const save = async (who: Person, table: string, row: object) => {
    const { error } = await who.db.from(table).upsert(row);
    return error?.message ?? null;
  };
  const todo = (over: Partial<HouseholdTask> = {}) =>
    ({ id: crypto.randomUUID(), group_id: groupId, title: "Buy a ring for Ben", private: true, assigned_to: ann.id, ...over }) as HouseholdTask;
  const sees = async (who: Person) => {
    const [lists, items] = await Promise.all([who.db.from("checklists").select("title").eq("group_id", groupId), who.db.from("checklist_task_items").select("label").eq("group_id", groupId)]);
    if (lists.error || items.error) throw new Error(lists.error?.message ?? items.error?.message);
    return [...lists.data.map((l) => l.title as string), ...items.data.map((i) => i.label as string)];
  };
  const stored = async (id: string) => (await admin!.from("checklists").select("*").eq("id", id).single()).data as Checklist;
  const itemOf = (list: Checklist) => buildChecklistItem({ checklistId: list.id, groupId, label: "Ask for the size", order: 0 });

  beforeAll(async () => {
    [ann, ben] = await Promise.all([person(), person()]);
  });

  beforeEach(async () => {
    groupId = crypto.randomUUID();
    const made = await admin!.from("groups").insert({ id: groupId, name: "Home", created_by: ann.id });
    if (made.error) throw new Error(made.error.message);
    const members = await admin!.from("group_members").upsert([ann, ben].map((p) => ({ group_id: groupId, user_id: p.id, role: p === ann ? "owner" : "member" })), { onConflict: "group_id,user_id", ignoreDuplicates: true });
    if (members.error) throw new Error(members.error.message);
  });

  /** Ann's to-do with the list "Add checklist" makes from it. */
  const withList = async (task: HouseholdTask) => {
    expect(await save(ann, "household_tasks", task)).toBeNull();
    const { checklist, taskPatch } = linkNewChecklistToTask({ task, createdBy: ann.id });
    expect(await save(ann, "checklists", checklist)).toBeNull();
    expect(await save(ann, "household_tasks", { ...task, ...taskPatch })).toBeNull();
    expect(await save(ann, "checklist_task_items", itemOf(checklist))).toBeNull();
    return checklist;
  };

  it("is only for the person whose to-do it is, items too", async () => {
    const list = await withList(todo());
    expect(await sees(ben)).toEqual([]);
    expect(await sees(ann)).toEqual(["Buy a ring for Ben", "Ask for the size"]);
    // Nor can Ben write to it by its id.
    expect(await save(ben, "checklist_task_items", itemOf(list))).toMatch(/row-level security/);
  });

  it("stays shared on a shared to-do", async () => {
    await withList(todo({ private: false, title: "Pack" }));
    expect(await sees(ben)).toEqual(["Pack", "Ask for the size"]);
  });

  it("follows the to-do both ways, and tells the other devices when it is shared again", async () => {
    const task = todo({ private: false });
    const list = await withList(task);
    const before = await stored(list.id);
    await save(ann, "household_tasks", { ...task, private: true });
    expect(await sees(ben)).toEqual([]);
    await save(ann, "household_tasks", { ...task, private: false });
    expect(await sees(ben)).toHaveLength(2);
    const after = await stored(list.id);
    expect(Date.parse(after.updated_at)).toBeGreaterThan(Date.parse(before.updated_at));
  });

  it("is hidden while it waits for its to-do, whichever arrives first", async () => {
    const task = todo();
    const { checklist } = linkNewChecklistToTask({ task, createdBy: ann.id });
    expect(await save(ann, "checklists", checklist)).toBeNull();
    expect(await sees(ben)).toEqual([]);
    await save(ann, "household_tasks", task);
    expect(await sees(ben)).toEqual([]);

    // A shared list with a date: its to-do arrives second and opens it.
    const shared = buildChecklist({ groupId, title: "Clean", scheduledDate: "2026-12-24", createdBy: ann.id });
    const reminder = buildLinkedTask({ checklist: shared });
    await save(ann, "checklists", { ...shared, linked_task_id: reminder.id });
    await save(ann, "household_tasks", reminder);
    expect(await sees(ben)).toEqual(["Clean"]);
  });

  it("is shared when it and its shared to-do arrive at the same moment", async () => {
    const pairs = Array.from({ length: 12 }, () => {
      const list = buildChecklist({ groupId, title: "Clean", scheduledDate: "2026-12-24", createdBy: ann.id });
      const reminder = buildLinkedTask({ checklist: list });
      return [save(ann, "checklists", { ...list, linked_task_id: reminder.id }), save(ann, "household_tasks", reminder)];
    });
    expect(await Promise.all(pairs.flat())).toEqual(Array(24).fill(null));
    expect(await sees(ben)).toHaveLength(12);
  });

  it("does not open up when an old device sends it back as shared, or the link goes", async () => {
    const list = await withList(todo());
    await save(ann, "checklists", { ...(await stored(list.id)), private: false, private_to: null });
    expect(await sees(ben)).toEqual([]);
    await save(ann, "checklists", { ...(await stored(list.id)), linked_task_id: null, private: false });
    expect(await sees(ben)).toEqual([]);
  });

  it("lets an item that comes before its list try again, and keeps it as private as the list", async () => {
    // The apps drop a write that row-level security refuses and retry a
    // foreign key error, so the item must get the second.
    const task = todo();
    const { checklist } = linkNewChecklistToTask({ task, createdBy: ann.id });
    const item = itemOf(checklist);
    const early = await ann.db.from("checklist_task_items").upsert(item).select();
    expect(early.error?.code).toBe("23503");
    await save(ann, "checklists", checklist);
    expect((await ann.db.from("checklist_task_items").upsert(item).select()).error).toBeNull();
    expect(await sees(ben)).toEqual([]);
    expect((await ben.db.from("checklist_task_items").upsert(itemOf(checklist)).select()).error?.code).toBe("42501");
  });

  it("leaves a shared copy shared when the list it came from turns private", async () => {
    const task = todo({ private: false, title: "Pack" });
    const source = await stored((await withList(task)).id);
    const copy = cloneRun({ source, items: [], createdBy: ann.id }).checklist;
    await save(ann, "checklists", copy);
    await save(ann, "household_tasks", { ...task, private: true });
    expect(await save(ben, "checklists", { ...(await stored(copy.id)), title: "Pack more" })).toBeNull();
    expect(await sees(ben)).toEqual(["Pack more"]);
  });

  it("stays Just me on its next run, also from an app that does not know the columns", async () => {
    const list = await withList(todo());
    const source = await stored(list.id);
    const items: ChecklistTaskItem[] = [];
    const next = cloneRun({ source, items, scheduledDate: "2026-12-30", createdBy: ann.id }).checklist;
    const reminder = buildLinkedTask({ checklist: next });
    expect(reminder).toMatchObject({ private: true, assigned_to: ann.id });
    await save(ann, "checklists", next);
    await save(ann, "household_tasks", reminder);
    await save(ann, "checklists", { ...next, linked_task_id: reminder.id });
    const unaware = Object.fromEntries(Object.entries(source).filter(([column]) => !["private", "private_to"].includes(column))) as typeof source;
    const old = cloneRun({ source: unaware, items, createdBy: ann.id }).checklist;
    expect(old).not.toHaveProperty("private");
    await save(ann, "checklists", old);
    expect(await sees(ben)).toEqual([]);
    const todos = await ben.db.from("household_tasks").select("title").eq("group_id", groupId);
    expect(todos.data).toEqual([]);
  });

  it("goes with its owner's account", async () => {
    const eve = await person();
    await admin!.from("group_members").insert({ group_id: groupId, user_id: eve.id, role: "member" });
    const task = todo({ assigned_to: eve.id, title: "Eve's" });
    await save(eve, "household_tasks", task);
    const { checklist } = linkNewChecklistToTask({ task, createdBy: eve.id });
    expect(await save(eve, "checklists", checklist)).toBeNull();
    const gone = await admin!.auth.admin.deleteUser(eve.id);
    expect(gone.error).toBeNull();
    expect((await admin!.from("checklists").select("id").eq("group_id", groupId)).data).toEqual([]);
  });
});
