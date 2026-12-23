import { z } from "zod";
import {
  carCareDue,
  carFacts,
  carFile,
  carHero,
  carName,
  carPlate,
  carServiceJob,
  linkedCosts,
  sortCars,
  type AssetLink,
  type Car,
  type CareJob,
  type CostItem,
} from "@homeup/core";
import { compact, fail, ok, personToday, toolRegistrar, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";
import { linkedFiles, type LinkedFile } from "./linked-files";
import { linkedContacts, type LinkedContact } from "./linked-contacts";
import { assetAssignParts, namedAssetItems, nonEmpty, visibleAssetItems } from "./asset-link-tools";

// Cars (HOUP-873): the Assistant's household tools (.docs/modules.md section
// 14). Each name is in the module's manifest, which gates it on the module.
// A car keeps only its name and plate. Its rego and warranty are files with
// an expiry, its mechanic a contact, its fuel, rego and service Costs lines,
// its checks Care jobs and its policy an Insurance policy (Guy's reuse rule,
// Dec 11). Household data goes through db (tool-data.ts). Guy's security
// rule: an assigned item is named only when this person can see it, and both
// ends must be in this household.

type Kind = "cost_line" | "policy" | "care_job";
const CAR = { type: "car", table: "cars", word: "Car" } as const;
const ROLE = z.enum(["fuel", "rego", "service"]);

export function carsTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { admin, userId } = ctx;
  const { tools, tool, db } = toolRegistrar(ctx);

  tool(
    "get_cars",
    {
      description:
        "Cars: the household's cars. Each has an id (for update_car, assign_to_car, link_document, link_contact), name, plate, its next date (hero: rego, warranty or the next care job), facts (rego and warranty dates from its files with an expiry, the service interval from its service care job), what is assigned to it (cost_lines with role fuel / rego / service and cents a month in the household currency, policies, care_jobs with next_due), its files and contacts. search narrows by name or plate.",
      inputSchema: { search: z.string().max(100).optional() },
    },
    async ({ search }) => {
      const needle = search?.trim().toLowerCase();
      const cars = sortCars(await db.rows<Car>("cars")).filter((c) => !needle || c.name.toLowerCase().includes(needle) || (c.plate ?? "").toLowerCase().includes(needle));
      if (!cars.length) return ok({ cars: [] });
      const ids = cars.map((c) => c.id);
      const [links, files, contacts] = await Promise.all([
        db.rows<AssetLink>("asset_links", (q) => q.eq("asset_type", "car").in("asset_id", ids)),
        ctx.enabled.has("documents") ? linkedFiles(db, "car", ids) : new Map<string, LinkedFile[]>(),
        ctx.enabled.has("contacts") ? linkedContacts(db, "car", ids) : new Map<string, LinkedContact[]>(),
      ]);
      const items = await visibleAssetItems(db, ctx.enabled, links);
      const today = await personToday(admin, userId);
      const costRows = [...items.cost_line.values()] as unknown as CostItem[];
      return ok({
        cars: cars.map((c) => {
          const mine = links.filter((l) => l.asset_id === c.id);
          const costs = linkedCosts(mine, costRows, today);
          const jobs = mine.flatMap((l) => (l.entity_type === "care_job" && items.care_job.has(l.entity_id) ? [items.care_job.get(l.entity_id) as unknown as CareJob] : []));
          const dated = (files.get(c.id) ?? []).map((f) => ({ id: f.id, title: f.title, expiry_date: f.expiry_date ?? null }));
          const rego = carFile(dated, "rego");
          const warranty = carFile(dated, "warranty");
          const hero = carHero({ car: c, rego, warranty, careJobs: jobs, today });
          const facts = carFacts({ rego, warranty, service: carServiceJob(jobs), today });
          return compact({
            id: c.id,
            name: c.name,
            plate: c.plate,
            hero: hero.value ?? undefined,
            facts: Object.fromEntries(facts.filter((f) => f.value).map((f) => [f.id, f.value])),
            cost_lines: costs.length ? costs.map((x) => compact({ id: x.item.id, name: x.item.name, role: x.role ?? undefined, cents_a_month: x.monthly, ended: x.ended || undefined })) : undefined,
            policies: nonEmpty(namedAssetItems(mine, items, "policy")),
            care_jobs: nonEmpty(namedAssetItems(mine, items, "care_job").map((j) => ({ ...j, due: carCareDue({ next_due: j.next_due ?? null, season_month: j.season_month ?? null }, today) ?? undefined }))),
            files: files.get(c.id),
            contacts: contacts.get(c.id),
          });
        }),
      });
    },
    { cars: [] },
  );

  tool(
    "add_car",
    {
      description:
        "Cars: add a car. It keeps only a name and a plate. Then link its rego and warranty papers with link_document (their expiry is the car's rego or warranty date), its mechanic with link_contact, and its fuel, rego and service lines, policy and care jobs with assign_to_car.",
      inputSchema: { name: z.string().min(1).max(120), plate: z.string().max(20).nullable().optional() },
    },
    async ({ name, plate }) => {
      const clean = carName(name);
      if (!clean) return fail("A car needs a name");
      const id = crypto.randomUUID();
      await db.insert("cars", { id, name: clean, plate: carPlate(plate), created_by: userId, deleted: false });
      return ok({ ok: true, id, name: clean });
    },
    null,
  );

  tool(
    "update_car",
    {
      description: "Cars: rename a car or change its plate.",
      inputSchema: { car_id: z.string(), name: z.string().min(1).max(120).optional(), plate: z.string().max(20).nullable().optional() },
    },
    async ({ car_id, name, plate }) => {
      const c = await db.row<Car>("cars", car_id);
      if (!c) return fail("Car not found");
      const patch: Partial<Car> = {};
      if (name !== undefined) {
        const clean = carName(name);
        if (!clean) return fail("A car needs a name");
        patch.name = clean;
      }
      if (plate !== undefined) patch.plate = carPlate(plate);
      await db.update("cars", c.id, patch);
      return ok({ ok: true, id: c.id, name: patch.name ?? c.name });
    },
    null,
  );

  tool(
    "delete_car",
    {
      description: "Cars: delete a car. Its cost lines, policies, care jobs, files and contacts stay where they are.",
      inputSchema: { car_id: z.string() },
    },
    async ({ car_id }) => {
      const c = await db.row<Car>("cars", car_id);
      if (!c) return fail("Car not found");
      await db.remove("cars", c.id);
      return ok({ ok: true, deleted: c.name });
    },
    null,
  );

  const assignInput = {
    car_id: z.string().describe("The car's id, from get_cars or add_car."),
    kind: z.enum(["cost_line", "policy", "care_job"]).describe("What to assign: a Costs line, an insurance policy or a care job."),
    item_id: z.string().describe("The cost line's id (get_costs cost_lines), the policy's id (get_insurance_policies) or the care job's id (get_care_jobs)."),
  };
  const parts = (car_id: string, kind: Kind, item_id: string) => assetAssignParts(db, ctx.enabled, CAR, car_id, kind, item_id);

  tool(
    "assign_to_car",
    {
      description:
        "Cars: assign a cost line, policy or care job to a car, so it shows on the car's page. For a cost line, role says what it is for the car: fuel, rego or service. A care job named like a service gives the car's Service fact. Assigning again only changes the role.",
      inputSchema: { ...assignInput, role: ROLE.nullable().optional().describe("Cost lines only: fuel, rego or service.") },
    },
    async ({ car_id, kind, item_id, role }) => {
      const p = await parts(car_id, kind, item_id);
      if ("problem" in p) return fail(p.problem!);
      const linkRole = kind === "cost_line" ? (role ?? null) : null;
      if (p.links.length) {
        if (kind === "cost_line" && role !== undefined) await db.update("asset_links", p.links.map((l) => l.id), { link_role: linkRole });
        return ok({ ok: true, car: p.owner.name, assigned: p.title, already_assigned: true });
      }
      await db.insert("asset_links", {
        id: crypto.randomUUID(),
        asset_type: "car",
        asset_id: p.owner.id,
        entity_type: p.t.entityType,
        entity_id: p.item.id,
        link_role: linkRole,
        created_by: userId,
        deleted: false,
      });
      return ok({ ok: true, car: p.owner.name, assigned: p.title });
    },
    null,
  );

  tool(
    "unassign_from_car",
    {
      description: "Cars: take a cost line, policy or care job off a car. The item itself stays.",
      inputSchema: assignInput,
    },
    async ({ car_id, kind, item_id }) => {
      const p = await parts(car_id, kind, item_id);
      if ("problem" in p) return fail(p.problem!);
      if (!p.links.length) return fail("That isn't assigned to the car");
      await db.remove("asset_links", p.links.map((l) => l.id));
      return ok({ ok: true, car: p.owner.name, unassigned: p.title });
    },
    null,
  );

  return tools;
}
