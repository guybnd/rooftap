import { z } from "zod";
import { contactFromInput, sortContacts, type Contact, type ContactLink } from "@homeup/core";
import { compact, fail, ok, toolRegistrar, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";

// Contacts (HOUP-839): the Assistant's household tools (.docs/modules.md
// section 14). Each name is in the module's manifest, which gates it on the
// module. Household data goes through db (tool-data.ts): a "Just me" contact
// is only for the person who made it, and never on a shared device. A link
// is named only when both its contact and its item are for this person.

const LINK_TARGETS = {
  todo: { entityType: "household_task", table: "household_tasks", feature: "household", word: "To-do" },
  policy: { entityType: "insurance_policy", table: "insurance_policies", feature: "insurance", word: "Policy" },
  place: { entityType: "place", table: "places", feature: "places", word: "Place" },
  car: { entityType: "car", table: "cars", feature: "cars", word: "Car" },
  health_check: { entityType: "health_check", table: "health_checks", feature: "health", word: "Health check" },
} as const;
type LinkTarget = keyof typeof LINK_TARGETS;
const TARGET_BY_TYPE = { household_task: "todo", insurance_policy: "policy", place: "place", car: "car", health_check: "health_check" } as const;
/** A place or a car has a name where to-dos and policies have a title. */
const titleOf = (r: { title?: string; name?: string }) => r.title ?? r.name ?? "";

const text = (max: number) => z.string().max(max).nullable().optional();
const FIELDS = {
  role: text(100).describe('What they do: "Insurance broker", "Pension agent".'),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/, "a two-letter country code")
    .nullable()
    .optional()
    .describe("Two-letter country code (AU, IL), when it matters."),
  phone: text(60),
  email: text(200),
  office: text(200).describe('Where they sit: "Tel Aviv".'),
  notes: text(2000),
};

export function contactsTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { userId } = ctx;
  const { tools, tool, db } = toolRegistrar(ctx);
  const shared = db.viewer.shared;

  /** The items a link can point at that this person sees, by type then id. */
  async function visibleItems(): Promise<Record<LinkTarget, Map<string, string>>> {
    const out: Record<LinkTarget, Map<string, string>> = { todo: new Map(), policy: new Map(), place: new Map(), car: new Map(), health_check: new Map() };
    await Promise.all(
      (Object.keys(LINK_TARGETS) as LinkTarget[]).map(async (to) => {
        const target = LINK_TARGETS[to];
        if (!ctx.enabled.has(target.feature)) return;
        const rows = await db.rows<{ id: string; title?: string; name?: string }>(target.table, undefined, to === "place" || to === "car" ? "id, name" : "id, title");
        for (const r of rows) out[to].set(r.id, titleOf(r));
      }),
    );
    return out;
  }

  const view = (c: Contact, links: ContactLink[], items: Record<LinkTarget, Map<string, string>>) => {
    const linked = links
      .filter((l) => l.contact_id === c.id)
      .flatMap((l) => {
        const to = TARGET_BY_TYPE[l.entity_type];
        const title = to ? items[to].get(l.entity_id) : undefined;
        return title ? [{ to, id: l.entity_id, title }] : [];
      })
      .filter((x, i, all) => all.findIndex((y) => y.to === x.to && y.id === x.id) === i);
    return compact({
      id: c.id,
      name: c.name,
      role: c.role,
      country: c.country,
      phone: c.phone,
      email: c.email,
      office: c.office,
      notes: c.notes,
      just_me: c.private || undefined,
      linked: linked.length ? linked : undefined,
    });
  };

  tool(
    "get_contacts",
    {
      description:
        "Contacts: the household's brokers, agents, tenants and providers, A to Z. Each has an id (for update_contact, link_contact), name, role, country, phone, email, office, notes and what it is linked to (linked: to-dos, policies, places and cars, with their ids). search narrows by name, role, phone, email, office or notes.",
      inputSchema: { search: z.string().max(100).optional() },
    },
    async ({ search }) => {
      const needle = search?.trim().toLowerCase();
      const contacts = sortContacts(await db.rows<Contact>("contacts")).filter(
        (c) => !needle || [c.name, c.role, c.phone, c.email, c.office, c.notes].some((v) => v?.toLowerCase().includes(needle)),
      );
      if (contacts.length === 0) return ok({ contacts: [] });
      const [links, items] = await Promise.all([
        db.rows<ContactLink>("contact_links", (q) => q.in("contact_id", contacts.map((c) => c.id))),
        visibleItems(),
      ]);
      return ok({ contacts: contacts.map((c) => view(c, links, items)) });
    },
    { contacts: [] },
  );

  tool(
    "add_contact",
    {
      description:
        "Contacts: add a broker, agent or provider. just_me keeps it to the person asking (not on a shared device). To link it to a to-do or a policy, call link_contact with its id.",
      inputSchema: { name: z.string().min(1).max(200), ...FIELDS, just_me: z.boolean().optional() },
    },
    async (args) => {
      if (args.just_me && shared) return fail("A shared device can't keep a contact to one person");
      const fields = contactFromInput({ ...args, private: !!args.just_me });
      if (!fields) return fail("A contact needs a name");
      const id = crypto.randomUUID();
      await db.insert("contacts", { id, ...fields, created_by: userId, deleted: false });
      return ok({ ok: true, id, name: fields.name });
    },
    null,
  );

  tool(
    "update_contact",
    {
      description: "Contacts: change a contact. Give only the fields to change; null clears one.",
      inputSchema: { contact_id: z.string(), name: z.string().min(1).max(200).optional(), ...FIELDS, just_me: z.boolean().optional() },
    },
    async ({ contact_id, ...args }) => {
      const c = await db.row<Contact>("contacts", contact_id);
      if (!c) return fail("Contact not found");
      if (args.just_me && (shared || c.created_by !== userId)) return fail("Only the person who added it can keep it to themselves");
      const merged = contactFromInput({
        name: args.name ?? c.name,
        role: args.role === undefined ? c.role : args.role,
        country: args.country === undefined ? c.country : args.country,
        phone: args.phone === undefined ? c.phone : args.phone,
        email: args.email === undefined ? c.email : args.email,
        office: args.office === undefined ? c.office : args.office,
        notes: args.notes === undefined ? c.notes : args.notes,
        private: args.just_me ?? c.private,
      });
      if (!merged) return fail("A contact needs a name");
      await db.update("contacts", c.id, merged);
      return ok({ ok: true, id: c.id, name: merged.name });
    },
    null,
  );

  tool(
    "delete_contact",
    {
      description: "Contacts: delete a contact. It comes off every to-do and policy it is on; the to-dos and policies stay.",
      inputSchema: { contact_id: z.string() },
    },
    async ({ contact_id }) => {
      const c = await db.row<Contact>("contacts", contact_id);
      if (!c) return fail("Contact not found");
      await db.remove("contacts", c.id);
      return ok({ ok: true, deleted: c.name });
    },
    null,
  );

  const linkInput = {
    contact_id: z.string().describe("The contact's id, from get_contacts or add_contact."),
    to: z.enum(["todo", "policy", "place", "car", "health_check"]).describe("What to link it to: a to-do, an insurance policy, a place (a tenant, agent or broker of a flat), a car (its mechanic) or a health check (its clinic)."),
    item_id: z.string().describe("The to-do's id (get_tasks), the policy's id (get_insurance_policies), the place's id (get_places) the car's id (get_cars) or the check's id (get_health_checks)."),
  };
  /** The contact and the item, or why they can't be linked. */
  const linkParts = async (contact_id: string, to: LinkTarget, item_id: string) => {
    const target = LINK_TARGETS[to];
    if (!ctx.enabled.has(target.feature)) return { problem: `${target.word}s are switched off in this household` } as const;
    const [contact, row] = await Promise.all([db.row<Contact>("contacts", contact_id), db.row<{ id: string; title?: string; name?: string }>(target.table, item_id)]);
    const item = row ? { id: row.id, title: titleOf(row) } : null;
    if (!contact) return { problem: "Contact not found" } as const;
    if (!item) return { problem: `${target.word} not found` } as const;
    const links = await db.rows<{ id: string }>(
      "contact_links",
      (q) => q.eq("contact_id", contact.id).eq("entity_type", target.entityType).eq("entity_id", item.id),
      "id",
    );
    return { target, contact, item, links } as const;
  };

  tool(
    "link_contact",
    {
      description: "Contacts: link a contact to a to-do, an insurance policy, a place, a car or a health check, so it shows in that item's Contact row in the app. Linking twice does nothing.",
      inputSchema: linkInput,
    },
    async ({ contact_id, to, item_id }) => {
      const parts = await linkParts(contact_id, to, item_id);
      if ("problem" in parts) return fail(parts.problem!);
      const { target, contact, item, links } = parts;
      if (links.length === 0) {
        await db.insert("contact_links", {
          id: crypto.randomUUID(),
          contact_id: contact.id,
          entity_type: target.entityType,
          entity_id: item.id,
          created_by: userId,
          deleted: false,
        });
      }
      return ok({ ok: true, contact: contact.name, linked_to: item.title, already_linked: links.length > 0 || undefined });
    },
    null,
  );

  tool(
    "unlink_contact",
    {
      description: "Contacts: take a contact off a to-do, an insurance policy, a place, a car or a health check. The contact and the item stay.",
      inputSchema: linkInput,
    },
    async ({ contact_id, to, item_id }) => {
      const parts = await linkParts(contact_id, to, item_id);
      if ("problem" in parts) return fail(parts.problem!);
      const { contact, item, links } = parts;
      if (links.length === 0) return fail("That contact isn't linked to it");
      await db.remove("contact_links", links.map((l) => l.id));
      return ok({ ok: true, contact: contact.name, unlinked_from: item.title });
    },
    null,
  );

  return tools;
}
