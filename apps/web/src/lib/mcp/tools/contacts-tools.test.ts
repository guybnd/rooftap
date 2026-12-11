import { describe, expect, it } from "vitest";
import { MCP_TOOL_BY_NAME } from "@homeup/core";
import { fakeAdmin } from "../fake-admin";
import { contactsTools } from "./contacts-tools";

// HOUP-839: the Contacts tools, and Guy's security rule (Dec 11): a "Just me"
// contact is only for its owner, and a link is named only when both its
// contact and its item are for this person.

type Row = Record<string, unknown>;
const G = "g1";
const ME = "u1";
const live = { deleted: false };
const on = new Set(["contacts", "household", "insurance"]);

const mira = { id: "c1", group_id: G, name: "Mira Levi", role: "Insurance broker", country: "IL", phone: "+972 50 1", email: null, office: "Tel Aviv", notes: null, private: false, created_by: ME, ...live };
const mine = { id: "c2", group_id: G, name: "My accountant", role: null, country: null, phone: null, email: null, office: null, notes: null, private: true, created_by: ME, ...live };
const theirs = { id: "c3", group_id: G, name: "Their lawyer", role: null, country: null, phone: "SECRET-PHONE", email: null, office: null, notes: null, private: true, created_by: "u2", ...live };
const task = { id: "t1", group_id: G, title: "Get the building policy schedule", private: false, assigned_to: null, ...live };
const theirTask = { id: "t2", group_id: G, title: "SECRET task", private: true, assigned_to: "u2", ...live };
const policy = { id: "p1", group_id: G, title: "Migdal building insurance", private: false, created_by: ME, ...live };

function setup(extra: Partial<Record<string, Row[]>> = {}, ctx: { enabled?: Set<string>; shared?: boolean; userId?: string } = {}) {
  const tables: Record<string, Row[]> = { contacts: [mira, mine, theirs], household_tasks: [task, theirTask], insurance_policies: [policy], contact_links: [], ...extra } as Record<string, Row[]>;
  const tools = contactsTools({ admin: fakeAdmin(tables), userId: ctx.userId ?? ME, groupId: G, shared: ctx.shared, enabled: (ctx.enabled ?? on) as never });
  const run = async (name: string, args: Row) => {
    const res = await tools.find((t) => t.name === name)!.handler(args);
    return { res, body: JSON.parse(res.content[0].text) };
  };
  return { tables, run };
}

describe("contacts tools", () => {
  it("registers every tool under the contacts module", () => {
    const tools = contactsTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    expect(tools.map((t) => t.name).sort()).toEqual(["add_contact", "delete_contact", "get_contacts", "link_contact", "unlink_contact", "update_contact"]);
    for (const t of tools) expect(MCP_TOOL_BY_NAME[t.name]?.module).toBe("contacts");
  });

  it("answers an empty list with no household", async () => {
    const [get] = contactsTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    const result = await get!.handler({});
    expect(JSON.parse(result.content[0].text)).toEqual({ contacts: [] });
  });

  it("lists contacts A to Z with what they link to, hiding someone else's Just me contact", async () => {
    const links = [
      { id: "l1", group_id: G, contact_id: "c1", entity_type: "insurance_policy", entity_id: "p1", ...live },
      { id: "l2", group_id: G, contact_id: "c1", entity_type: "household_task", entity_id: "t1", ...live },
      { id: "l3", group_id: G, contact_id: "c1", entity_type: "household_task", entity_id: "t2", ...live },
    ];
    const { body } = await setup().run("get_contacts", {});
    expect(body.contacts.map((c: Row) => c.name)).toEqual(["Mira Levi", "My accountant"]);
    const withLinks = await setup({ contact_links: links }).run("get_contacts", { search: "broker" });
    expect(withLinks.body.contacts).toHaveLength(1);
    expect(withLinks.body.contacts[0].linked).toEqual([
      { to: "policy", id: "p1", title: "Migdal building insurance" },
      { to: "todo", id: "t1", title: "Get the building policy schedule" },
    ]);
    expect(JSON.stringify(withLinks.body)).not.toContain("SECRET");
  });

  it("keeps a Just me contact off a shared device, even for its owner", async () => {
    const { body } = await setup({}, { shared: true }).run("get_contacts", {});
    expect(body.contacts.map((c: Row) => c.name)).toEqual(["Mira Levi"]);
    expect((await setup({}, { shared: true }).run("add_contact", { name: "X", just_me: true })).res.isError).toBe(true);
  });

  it("adds, changes and deletes a contact", async () => {
    const { tables, run } = setup();
    const added = await run("add_contact", { name: " Yossi ", role: "Pension agent", country: "il", just_me: true });
    expect(added.body).toMatchObject({ ok: true, name: "Yossi" });
    const row = tables.contacts.find((c) => c.name === "Yossi")!;
    expect(row).toMatchObject({ role: "Pension agent", country: "IL", private: true, created_by: ME, group_id: G });
    await run("update_contact", { contact_id: row.id, phone: "03 555", role: null });
    expect(tables.contacts.find((c) => c.id === row.id)).toMatchObject({ phone: "03 555", role: null, name: "Yossi" });
    await run("delete_contact", { contact_id: row.id });
    expect(tables.contacts.find((c) => c.id === row.id)!.deleted).toBe(true);
  });

  it("won't read, change or link someone else's Just me contact", async () => {
    const { tables, run } = setup();
    expect((await run("update_contact", { contact_id: "c3", name: "Changed" })).res.isError).toBe(true);
    expect((await run("delete_contact", { contact_id: "c3" })).res.isError).toBe(true);
    expect((await run("link_contact", { contact_id: "c3", to: "todo", item_id: "t1" })).res.isError).toBe(true);
    expect(tables.contacts.find((c) => c.id === "c3")).toMatchObject({ name: "Their lawyer", deleted: false });
    expect(tables.contact_links).toEqual([]);
  });

  it("links a contact once, refuses someone else's Just me to-do and a switched-off module, and unlinks", async () => {
    const { tables, run } = setup();
    expect((await run("link_contact", { contact_id: "c1", to: "policy", item_id: "p1" })).body).toMatchObject({ ok: true, linked_to: "Migdal building insurance" });
    expect((await run("link_contact", { contact_id: "c1", to: "policy", item_id: "p1" })).body).toMatchObject({ already_linked: true });
    expect((await run("link_contact", { contact_id: "c1", to: "todo", item_id: "t2" })).res.isError).toBe(true);
    expect(tables.contact_links).toHaveLength(1);
    expect(tables.contact_links[0]).toMatchObject({ contact_id: "c1", entity_type: "insurance_policy", entity_id: "p1", group_id: G, deleted: false });

    const off = setup({}, { enabled: new Set(["contacts", "household"]) });
    expect((await off.run("link_contact", { contact_id: "c1", to: "policy", item_id: "p1" })).res.isError).toBe(true);

    expect((await run("unlink_contact", { contact_id: "c1", to: "policy", item_id: "p1" })).body).toMatchObject({ ok: true });
    expect(tables.contact_links[0]!.deleted).toBe(true);
    expect((await run("unlink_contact", { contact_id: "c1", to: "policy", item_id: "p1" })).res.isError).toBe(true);
  });
});
