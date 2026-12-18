import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Tegan asked the Assistant to "assign guy a task for 2pm Monday" and it
// refused: create_task took member user ids only, and the Assistant is told
// to use names, never ids, so it had no id to pass. Every tool field that
// takes a person is now built from PERSON, USER_IDS or PEOPLE (tool-kit.ts),
// and the registrar reads a name in any case before the handler runs.

const TEGAN = "11111111-1111-4111-8111-111111111111";
const GUY = "22222222-2222-4222-8222-222222222222";
const KITCHEN = "33333333-3333-4333-8333-333333333333";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/member-names", () => ({
  memberNames: vi.fn(
    async () =>
      new Map([
        [TEGAN, "Tegan"],
        [GUY, "Guy"],
        [KITCHEN, "kitchen"],
      ]),
  ),
}));

import { MCP_TOOLS } from "@/lib/mcp-tools";
import { householdTools } from "./household-tools";
import { fakeAdmin } from "./fake-admin";
import { isPersonField } from "./tool-kit";

type Row = Record<string, unknown>;
const enabled = new Set(MCP_TOOLS.map((t) => t.module));

function setup() {
  const tables: Record<string, Row[]> = {
    groups: [{ id: "g1" }],
    group_members: [TEGAN, GUY, KITCHEN].map((user_id) => ({ group_id: "g1", user_id })),
    user_settings: [{ user_id: TEGAN, timezone: "Australia/Sydney" }],
    household_tasks: [],
    events: [],
  };
  const tools = householdTools({ admin: fakeAdmin(tables), userId: TEGAN, groupId: "g1", enabled, shared: true });
  const run = async (name: string, args: Row) => {
    const t = tools.find((x) => x.name === name)!;
    const res = await t.handler(z.object(t.inputSchema ?? {}).parse(args) as never);
    return { res, body: JSON.parse(res.content[0].text) };
  };
  return { tables, run };
}

describe("tools take household members by name", () => {
  it("assigns a to-do to guy, in any case", async () => {
    const { tables, run } = setup();
    const { res } = await run("create_task", { title: "Go to the hairdresser", due_date: "2026-12-21", due_time: "14:00", assignee_user_ids: ["guy"] });
    expect(res.isError).toBeFalsy();
    expect(tables.household_tasks[0]).toMatchObject({ assigned_to: GUY, private: false });
  });

  it("reads a list sent as text and keeps ids", async () => {
    const { tables, run } = setup();
    await run("create_task", { title: "Bins", assignee_user_ids: `GUY, ${TEGAN}` });
    expect(tables.household_tasks[0]).toMatchObject({ assigned_to: GUY, assignees: [GUY, TEGAN] });
  });

  it("names the event's person by name", async () => {
    const { tables, run } = setup();
    const { res } = await run("create_event", { title: "Hairdresser", starts_at: "2026-12-21T14:00", assigned_to: "Guy" });
    expect(res.isError).toBeFalsy();
    expect(tables.events[0]).toMatchObject({ assigned_to: GUY });
  });

  it("refuses a name nobody has, listing the members", async () => {
    const { tables, run } = setup();
    const { res, body } = await run("create_task", { title: "Bins", assignee_user_ids: ["Dev"] });
    expect(res.isError).toBe(true);
    expect(body).toEqual({ error: 'No household member is called "Dev". The household members are Tegan, Guy, kitchen.' });
    expect(tables.household_tasks).toHaveLength(0);
  });

  it("builds every person field from PERSON, USER_IDS or PEOPLE", () => {
    // A field named for a member (…_user_id, …_user_ids, assignee…, assigned_to…)
    // that skips the shared schemas would take ids only again.
    const looksLikePerson = /(_user_ids?|^assignee|^assigned_to)/;
    const missed: string[] = [];
    let found = 0;
    for (const t of householdTools({ admin: fakeAdmin({}), userId: TEGAN, groupId: "g1", enabled })) {
      for (const [key, schema] of Object.entries(t.inputSchema ?? {})) {
        if (!looksLikePerson.test(key)) continue;
        found++;
        if (!isPersonField(schema as z.ZodType)) missed.push(`${t.name}.${key}`);
      }
    }
    expect(found).toBeGreaterThan(10);
    expect(missed).toEqual([]);
  });
});
