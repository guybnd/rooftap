import { z } from "zod";
import {
  linkedCosts,
  monthStartISO,
  placeCountry,
  placeHero,
  placeName,
  rentMonthId,
  clampRentDay,
  rentYearCells,
  sortPlaces,
  todayISO,
  type AssetEntityType,
  type AssetLink,
  type CostItem,
  type Place,
  type PlaceRentMonth,
} from "@homeup/core";
import { compact, fail, ok, toolRegistrar, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";
import { linkedFiles, type LinkedFile } from "./linked-files";
import { linkedContacts, type LinkedContact } from "./linked-contacts";

// Places (HOUP-836): the Assistant's household tools (.docs/modules.md
// section 14). Each name is in the module's manifest, which gates it on the
// module. A place keeps only its name, country and role; its money is Costs
// lines, its lease a file, its people contacts (Guy's reuse rule, Dec 11).
// Household data goes through db (tool-data.ts). Guy's security rule: an
// assigned item is named only when this person can see it (a "Just me" to-do
// or policy stays hidden), and both ends must be in this household.

const TARGETS = {
  cost_line: { entityType: "cost_item", table: "cost_items", module: "costs", word: "Cost line" },
  policy: { entityType: "insurance_policy", table: "insurance_policies", module: "insurance", word: "Policy" },
  todo: { entityType: "household_task", table: "household_tasks", module: "household", word: "To-do" },
} as const;
type Target = keyof typeof TARGETS;
const TARGET_BY_TYPE: Record<AssetEntityType, Target> = { cost_item: "cost_line", insurance_policy: "policy", household_task: "todo" };

const ROLE = z.enum(["rent", "mortgage", "building_fees"]);
const COUNTRY = z.string().regex(/^[A-Za-z]{2}$/, "a two-letter country code").nullable().optional().describe("Two-letter country code (AU, IL).");
const PLACE_ROLE = z
  .enum(["we_pay", "we_are_paid"])
  .describe("we_are_paid: a flat or house the household lets out. we_pay: one it pays for (a rental it lives in, a storage unit).");

export function placesTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { userId } = ctx;
  const { tools, tool, db } = toolRegistrar(ctx);

  /** The items of each kind this person can see, among the ids given. */
  async function visible(links: readonly AssetLink[]) {
    const out: Record<Target, Map<string, Record<string, unknown>>> = { cost_line: new Map(), policy: new Map(), todo: new Map() };
    await Promise.all(
      (Object.keys(TARGETS) as Target[]).map(async (to) => {
        const t = TARGETS[to];
        if (!ctx.enabled.has(t.module)) return;
        const ids = [...new Set(links.filter((l) => l.entity_type === t.entityType).map((l) => l.entity_id))];
        if (!ids.length) return;
        const rows = await db.rows<Record<string, unknown> & { id: string }>(t.table, (q) => q.in("id", ids));
        for (const r of rows) out[to].set(r.id, r);
      }),
    );
    return out;
  }

  tool(
    "get_places",
    {
      description:
        "Places: the household's flats and houses, each marked we_are_paid (let out) or we_pay. Each has an id (for update_place, assign_to_place, log_rent), name, country, what is assigned to it (cost_lines with role rent / mortgage / building_fees and cents a month in the household currency, policies, todos), its files and contacts, and rent: this year's months as in, late or missing with the day it came in (no amounts: the money is in Costs). rent_cents_a_month is the linked rent line. search narrows by name.",
      inputSchema: { search: z.string().max(100).optional() },
    },
    async ({ search }) => {
      const needle = search?.trim().toLowerCase();
      const places = sortPlaces(await db.rows<Place>("places")).filter((p) => !needle || p.name.toLowerCase().includes(needle));
      if (!places.length) return ok({ places: [] });
      const ids = places.map((p) => p.id);
      const [links, rent, files, contacts] = await Promise.all([
        db.rows<AssetLink>("asset_links", (q) => q.eq("asset_type", "place").in("asset_id", ids)),
        db.rows<PlaceRentMonth>("place_rent_months", (q) => q.in("place_id", ids)),
        ctx.enabled.has("documents") ? linkedFiles(db, "place", ids) : new Map<string, LinkedFile[]>(),
        ctx.enabled.has("contacts") ? linkedContacts(db, "place", ids) : new Map<string, LinkedContact[]>(),
      ]);
      const items = await visible(links);
      const today = todayISO();
      const costRows = [...items.cost_line.values()] as unknown as CostItem[];
      return ok({
        places: places.map((p) => {
          const mine = links.filter((l) => l.asset_id === p.id);
          const costs = linkedCosts(mine, costRows, today);
          const hero = placeHero(p, costs);
          const named = (to: Target) =>
            mine
              .filter((l) => TARGET_BY_TYPE[l.entity_type] === to)
              .flatMap((l) => {
                const r = items[to].get(l.entity_id);
                return r ? [compact({ id: r.id as string, title: (r.title ?? r.name) as string, done: to === "todo" ? (r.done as boolean) || undefined : undefined })] : [];
              });
          const months = rentYearCells(rent, p.id, today)
            .filter((c) => c.state !== "upcoming")
            .map((c) => {
              const row = rent.find((r) => r.place_id === p.id && r.month.slice(0, 10) === c.month);
              return compact({ month: c.month.slice(0, 7), state: c.state, came_in_on: row?.came_in_on ?? undefined });
            });
          return compact({
            id: p.id,
            name: p.name,
            country: p.country,
            role: p.role,
            rent_cents_a_month: p.role === "we_are_paid" ? (hero.amount ?? undefined) : undefined,
            cost_lines: costs.length ? costs.map((c) => compact({ id: c.item.id, name: c.item.name, role: c.role ?? undefined, cents_a_month: c.monthly, ended: c.ended || undefined })) : undefined,
            policies: nonEmpty(named("policy")),
            todos: nonEmpty(named("todo")),
            files: files.get(p.id),
            contacts: contacts.get(p.id),
            rent: months,
          });
        }),
      });
    },
    { places: [] },
  );

  tool(
    "add_place",
    {
      description:
        "Places: add a flat or house. It keeps only a name, a country and whether the household pays for it or is paid for it. Then link its money with assign_to_place (cost lines with a role), its lease and files with link_document, and its tenants or agent with link_contact.",
      inputSchema: { name: z.string().min(1).max(120), role: PLACE_ROLE.optional(), country: COUNTRY },
    },
    async ({ name, role, country }) => {
      const clean = placeName(name);
      if (!clean) return fail("A place needs a name");
      const id = crypto.randomUUID();
      await db.insert("places", { id, name: clean, role: role ?? "we_are_paid", country: placeCountry(country), created_by: userId, deleted: false });
      return ok({ ok: true, id, name: clean });
    },
    null,
  );

  tool(
    "update_place",
    {
      description: "Places: rename a place, or change its country or whether the household pays for it or is paid for it.",
      inputSchema: { place_id: z.string(), name: z.string().min(1).max(120).optional(), role: PLACE_ROLE.optional(), country: COUNTRY },
    },
    async ({ place_id, name, role, country }) => {
      const p = await db.row<Place>("places", place_id);
      if (!p) return fail("Place not found");
      const patch: Partial<Place> = {};
      if (name !== undefined) {
        const clean = placeName(name);
        if (!clean) return fail("A place needs a name");
        patch.name = clean;
      }
      if (role) patch.role = role;
      if (country !== undefined) patch.country = placeCountry(country);
      await db.update("places", p.id, patch);
      return ok({ ok: true, id: p.id, name: patch.name ?? p.name });
    },
    null,
  );

  tool(
    "delete_place",
    {
      description: "Places: delete a place. Its cost lines, policies, to-dos, files and contacts stay where they are.",
      inputSchema: { place_id: z.string() },
    },
    async ({ place_id }) => {
      const p = await db.row<Place>("places", place_id);
      if (!p) return fail("Place not found");
      await db.remove("places", p.id);
      return ok({ ok: true, deleted: p.name });
    },
    null,
  );

  const assignInput = {
    place_id: z.string().describe("The place's id, from get_places or add_place."),
    kind: z.enum(["cost_line", "policy", "todo"]).describe("What to assign: a Costs line, an insurance policy or a to-do."),
    item_id: z.string().describe("The cost line's id (get_costs cost_lines), the policy's id (get_insurance_policies) or the to-do's id (get_tasks)."),
  };
  /** The place and the item, or why they can't be linked. */
  const parts = async (place_id: string, kind: Target, item_id: string) => {
    const t = TARGETS[kind];
    if (!ctx.enabled.has(t.module)) return { problem: `${t.word}s are switched off in this household` } as const;
    const [place, item] = await Promise.all([db.row<Place>("places", place_id), db.row<{ id: string; title?: string; name?: string }>(t.table, item_id)]);
    if (!place) return { problem: "Place not found" } as const;
    if (!item) return { problem: `${t.word} not found` } as const;
    const links = await db.rows<AssetLink>(
      "asset_links",
      (q) => q.eq("asset_type", "place").eq("asset_id", place.id).eq("entity_type", t.entityType).eq("entity_id", item.id),
    );
    return { t, place, item, title: item.title ?? item.name ?? "", links } as const;
  };

  tool(
    "assign_to_place",
    {
      description:
        "Places: assign a cost line, policy or to-do to a place, so it shows on the place's page. For a cost line, role says what it is for the place: rent (money in), mortgage or building_fees; the page's rent and mortgage figures come from these. Assigning again only changes the role.",
      inputSchema: { ...assignInput, role: ROLE.nullable().optional().describe("Cost lines only: rent, mortgage or building_fees.") },
    },
    async ({ place_id, kind, item_id, role }) => {
      const p = await parts(place_id, kind, item_id);
      if ("problem" in p) return fail(p.problem!);
      const linkRole = kind === "cost_line" ? (role ?? null) : null;
      if (p.links.length) {
        if (kind === "cost_line" && role !== undefined) await db.update("asset_links", p.links.map((l) => l.id), { link_role: linkRole });
        return ok({ ok: true, place: p.place.name, assigned: p.title, already_assigned: true });
      }
      await db.insert("asset_links", {
        id: crypto.randomUUID(),
        asset_type: "place",
        asset_id: p.place.id,
        entity_type: p.t.entityType,
        entity_id: p.item.id,
        link_role: linkRole,
        created_by: userId,
        deleted: false,
      });
      return ok({ ok: true, place: p.place.name, assigned: p.title });
    },
    null,
  );

  tool(
    "unassign_from_place",
    {
      description: "Places: take a cost line, policy or to-do off a place. The item itself stays.",
      inputSchema: assignInput,
    },
    async ({ place_id, kind, item_id }) => {
      const p = await parts(place_id, kind, item_id);
      if ("problem" in p) return fail(p.problem!);
      if (!p.links.length) return fail("That isn't assigned to the place");
      await db.remove("asset_links", p.links.map((l) => l.id));
      return ok({ ok: true, place: p.place.name, unassigned: p.title });
    },
    null,
  );

  tool(
    "log_rent",
    {
      description:
        "Places: log a month's rent on a place's rent grid: in (on time), late, or missing (clears the month). came_in_on is the day it came in (YYYY-MM-DD). No amounts: the money is the place's rent line in Costs.",
      inputSchema: {
        place_id: z.string(),
        month: z.string().regex(/^\d{4}-\d{2}$/, "YYYY-MM").describe("The month, YYYY-MM."),
        status: z.enum(["in", "late", "missing"]),
        came_in_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD").nullable().optional(),
      },
    },
    async ({ place_id, month, status, came_in_on }) => {
      const p = await db.row<Place>("places", place_id);
      if (!p) return fail("Place not found");
      const m = Number(month.slice(5, 7));
      if (m < 1 || m > 12) return fail("month must be YYYY-MM with a month from 01 to 12");
      if (came_in_on && !realDay(came_in_on)) return fail("came_in_on is not a real day");
      const key = monthStartISO(`${month}-01`);
      // The same id the apps give this month (rentMonthId), so both meet on one row.
      const id = rentMonthId(p.id, key);
      const live = await db.rows<PlaceRentMonth>("place_rent_months", (q) => q.eq("id", id));
      if (status === "missing") {
        if (live.length) await db.remove("place_rent_months", id);
        return ok({ ok: true, place: p.name, month, status });
      }
      const fields = { status, came_in_on: clampRentDay(key, status, came_in_on ?? null, todayISO()) };
      if (live.length) await db.update("place_rent_months", id, fields);
      else {
        try {
          await db.insert("place_rent_months", { id, place_id: p.id, month: key, ...fields, created_by: userId, deleted: false });
        } catch (e) {
          // A cleared month keeps its row: bring it back. Any other error stands.
          if (!/duplicate key/i.test(e instanceof Error ? e.message : "")) throw e;
          await db.update("place_rent_months", id, { ...fields, deleted: false });
        }
      }
      return ok({ ok: true, place: p.name, month, status });
    },
    null,
  );

  return tools;
}

/** Whether 'YYYY-MM-DD' names a day that exists (not Feb 30). */
function realDay(iso: string): boolean {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return !!last && d >= 1 && d <= last;
}

function nonEmpty<T>(list: T[]): T[] | undefined {
  return list.length ? list : undefined;
}
