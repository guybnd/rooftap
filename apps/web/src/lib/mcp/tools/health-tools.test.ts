import { describe, expect, it } from "vitest";
import { MCP_TOOL_BY_NAME } from "@homeup/core";
import { fakeAdmin } from "../fake-admin";
import { healthTools } from "./health-tools";

// The Health tools. A check is only for the person who added it and the
// members they share it with; its files and its clinic keep their own privacy.

type Row = Record<string, unknown>;
const G = "g1";
const ME = "u1";
const AVA = "u2";

const check = (id: string, over: Row = {}): Row => ({
  id,
  group_id: G,
  title: "Blood work",
  kind: "blood",
  person_name: null,
  state: "active",
  every_n: 1,
  every_unit: "year",
  next_due: "2099-06-14",
  last_done: "2098-06-14",
  booked_on: null,
  booked_time: null,
  remind: true,
  remind_days_before: 21,
  done_log: [],
  notes: null,
  private: true,
  shared_with: [],
  created_by: ME,
  deleted: false,
  ...over,
});

function setup(checks: Row[], { userId = ME, shared = false, extra = {} }: { userId?: string; shared?: boolean; extra?: Record<string, Row[]> } = {}) {
  const tables: Record<string, Row[]> = {
    health_checks: checks,
    group_members: [{ group_id: G, user_id: ME }, { group_id: G, user_id: AVA }],
    documents: [],
    document_links: [],
    contacts: [],
    contact_links: [],
    ...extra,
  };
  const tools = healthTools({ admin: fakeAdmin(tables), userId, groupId: G, shared, enabled: new Set(["health", "documents", "contacts"]) as never });
  return async (name: string, args: Row = {}) => {
    const res = await tools.find((t) => t.name === name)!.handler(args);
    return { failed: !!res.isError, body: JSON.parse(res.content[0].text) as Row & { checks?: Row[] }, text: res.content[0].text };
  };
}

describe("health tools", () => {
  it("registers every tool under the health module", () => {
    const tools = healthTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    expect(tools.map((t) => t.name).sort()).toEqual(["add_health_check", "get_health_checks", "update_health_check"]);
    for (const t of tools) expect(MCP_TOOL_BY_NAME[t.name]?.module).toBe("health");
  });

  it("answers an empty list with no household", async () => {
    const tools = healthTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    const result = await tools.find((t) => t.name === "get_health_checks")!.handler({});
    expect(JSON.parse(result.content[0].text)).toEqual({ checks: [] });
  });

  it("lists yours, the ones shared with you and the household's, never another person's", async () => {
    const run = setup([
      check("mine"),
      check("secret", { title: "SECRET", created_by: AVA }),
      check("shared", { created_by: AVA, shared_with: [ME] }),
      check("kid", { created_by: AVA, private: false, person_name: "Leo" }),
    ]);
    const { body, text } = await run("get_health_checks");
    expect(body.checks!.map((c) => c.id).sort()).toEqual(["kid", "mine", "shared"]);
    expect(text).not.toContain("SECRET");
  });

  it("leaves every private check out of the household's shared chat, also yours", async () => {
    const run = setup([check("mine"), check("kid", { private: false, person_name: "Leo" })], { shared: true });
    expect((await run("get_health_checks")).body.checks!.map((c) => c.id)).toEqual(["kid"]);
    expect((await run("update_health_check", { check_id: "mine", action: "done" })).failed).toBe(true);
  });

  it("names a check's files with their expiry, and never someone else's Just me file", async () => {
    const link = (id: string, document_id: string) => ({ id, group_id: G, document_id, entity_type: "health_check", entity_id: "mine", created_at: id });
    const run = setup([check("mine")], {
      extra: {
        document_links: [link("l1", "d1"), link("l2", "d2")],
        documents: [
          { id: "d1", group_id: G, title: "Referral, Dr Chen", expiry_date: "2099-02-10", private: true, uploaded_by: ME, deleted: false },
          { id: "d2", group_id: G, title: "SECRET file", private: true, uploaded_by: AVA, deleted: false },
        ],
      },
    });
    const { body, text } = await run("get_health_checks");
    expect(body.checks![0]).toMatchObject({ last_done: "2098-06-14", files: [{ id: "d1", title: "Referral, Dr Chen", link: "/documents?open=store%3Ad1", expiry_date: "2099-02-10" }] });
    expect(text).not.toContain("SECRET");
  });

  it("adds a check that only you see, unless you say who else", async () => {
    const rows: Row[] = [];
    const run = setup(rows);
    expect((await run("add_health_check", { title: "Dentist", kind: "dentist", every_n: 6, every_unit: "month", last_done: "2026-12-01" })).body).toMatchObject({ next_due: "2027-06-01", seen_by: "only you" });
    await run("add_health_check", { title: "Eye test", shared_with_user_ids: [AVA] });
    await run("add_health_check", { title: "Dentist", for_person: "Leo", everyone_sees_it: true });
    expect(rows.map((r) => [r.private, r.shared_with, r.created_by])).toEqual([[true, [], ME], [true, [AVA], ME], [false, [], ME]]);
  });

  it("records it done, clears the booking and works out the next date", async () => {
    const rows = [check("mine", { next_due: "2026-06-14", last_done: "2025-06-14", booked_on: "2026-06-20", booked_time: "09:30" })];
    const run = setup(rows);
    expect((await run("update_health_check", { check_id: "mine", action: "done", done_on: "2026-06-20" })).body).toMatchObject({ next_due: "2027-06-20" });
    expect(rows[0]).toMatchObject({ last_done: "2026-06-20", booked_on: null, booked_time: null });
    expect((await run("update_health_check", { check_id: "mine", action: "done", done_on: "2099-01-01" })).failed).toBe(true);
  });

  it("lets someone it is shared with book it, but not share it on, show it to everyone or delete it", async () => {
    const rows = [check("shared", { created_by: AVA, shared_with: [ME] })];
    const run = setup(rows);
    expect((await run("update_health_check", { check_id: "shared", booked_on: "2099-01-12", booked_time: "09:30" })).failed).toBe(false);
    expect(rows[0]).toMatchObject({ booked_on: "2099-01-12", booked_time: "09:30" });
    for (const change of [{ everyone_sees_it: true }, { shared_with_user_ids: [] }, { action: "delete" }]) {
      expect((await run("update_health_check", { check_id: "shared", ...change })).failed, JSON.stringify(change)).toBe(true);
    }
    expect(rows[0]).toMatchObject({ private: true, shared_with: [ME], deleted: false });
  });

  it("shows a child's check to the household unless told otherwise", async () => {
    const rows: Row[] = [];
    const run = setup(rows);
    await run("add_health_check", { title: "Dentist", for_person: "Leo" });
    await run("add_health_check", { title: "Dentist", for_person: "Leo", everyone_sees_it: false });
    await run("add_health_check", { title: "Dentist", for_person: "Leo", shared_with_user_ids: [AVA] });
    await run("add_health_check", { title: "Dentist", for_person: "Leo", shared_with_user_ids: [] });
    expect(rows.map((r) => [r.private, r.shared_with])).toEqual([[false, []], [true, []], [true, [AVA]], [true, []]]);
  });

  it("does not add a private check in the household's chat, where it could not find it again", async () => {
    const rows: Row[] = [];
    const run = setup(rows, { shared: true });
    expect((await run("add_health_check", { title: "Dentist" })).failed).toBe(true);
    expect((await run("add_health_check", { title: "Dentist", for_person: "Leo" })).failed).toBe(false);
    expect(rows).toHaveLength(1);
    expect((await run("update_health_check", { check_id: rows[0].id, everyone_sees_it: false })).failed).toBe(true);
    expect(rows[0]).toMatchObject({ private: false });
  });

  it("keeps who a private check is shared with when it is told again that it is private", async () => {
    const rows = [check("mine", { shared_with: [AVA] })];
    const run = setup(rows);
    await run("update_health_check", { check_id: "mine", title: "Bloods", everyone_sees_it: false });
    expect(rows[0]).toMatchObject({ title: "Bloods", private: true, shared_with: [AVA] });
  });

  it("holds the reminder to half of how often the check comes round", async () => {
    const rows: Row[] = [];
    const run = setup(rows);
    await run("add_health_check", { title: "Physio", every_n: 2, every_unit: "week" });
    expect(rows[0]).toMatchObject({ remind_days_before: 7 });
    const old = [check("mine", { remind_days_before: 42 })];
    await setup(old)("update_health_check", { check_id: "mine", every_n: 1, every_unit: "month" }).then((r) => expect(r.body).toMatchObject({ reminder_days_before: 14 }));
    expect(old[0]).toMatchObject({ remind_days_before: 14 });
  });
});
