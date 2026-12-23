import { z } from "zod";
import {
  AISLE_ORDER,
  buildLibraryMap,
  buildNeededGroceryItem,
  fetchCustomAisles,
  fetchItemLibrary,
  groceryAisleId,
  groceryStatusPatch,
  matchGrocery,
  type GroceryItem,
} from "@homeup/core";
import { basic, DETAIL, fail, ok, personToday, toolRegistrar, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";

// Groceries. A private item is its owner's (tool-data.ts).

const GROCERY_STATUSES: [GroceryItem["status"], ...GroceryItem["status"][]] = ["needed", "have", "bought"];
const GROCERY_BASIC = [
  "id",
  "name",
  "quantity",
  "unit",
  "aisle",
  "status",
  "notes",
  "is_essential",
  "expiry_date",
  "price_cents",
  "last_purchased_at",
] as const;

const AISLE = z.string().describe(`One of ${AISLE_ORDER.join(", ")}, or one of the household's own aisles.`);
const SINCE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T.+)?$/)
  .refine((v) => !Number.isNaN(Date.parse(v)));

/** What an item was before a tool changed it, as update_grocery_item takes it: the chat's Undo puts it back. */
export function groceryWas(item: GroceryItem, changed: readonly string[]): Record<string, unknown> {
  const was: Record<string, unknown> = {};
  for (const key of changed) was[key] = item[key as keyof GroceryItem] ?? null;
  if ("status" in was) {
    const since = (item.status === "bought" ? item.last_purchased_at : null) ?? item.status_changed_at;
    if (since) was.since = since;
  }
  return was;
}

export function groceriesTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { userId, admin } = ctx;
  const { tools, tool, db, groupId } = toolRegistrar(ctx);

  tool(
    "get_grocery_items",
    {
      description:
        "Household grocery list items visible to the authenticated user. Pass status 'needed' for the shopping list; 'have' is the pantry stock, which is usually most of the list, so ask for it only when you need it. Pass search to find items by name in every status (to check whether something is already there).",
      inputSchema: {
        status: z.enum(["needed", "have", "bought"]).optional(),
        search: z.string().optional().describe("Part of a name, ignoring case; matches every status unless status is given."),
        detail: DETAIL,
      },
    },
    async ({ status, search, detail }) => {
      // In a chat the household shares, private items stay out, the asker's own too (tool-data.ts).
      const visible = (await db.rows<GroceryItem>("grocery_items"))
        .filter((i) => !status || i.status === status)
        .filter((i) => !search?.trim() || i.name.toLowerCase().includes(search.trim().toLowerCase()));
      const items = detail === "full" ? visible : visible.map((i) => basic(i, GROCERY_BASIC));
      return ok(items);
    },
  );

  tool(
    "create_grocery_item",
    {
      description:
        "Add an item to the household grocery list, attributed to the authenticated user, or say what the household has: status needed (the default) puts it on the list, have means it is at home, bought means just got. A name already there (any status, \"egg\" is \"Eggs\") is not added twice: that item gets the status and the fields given. The result's `outcome` says which: added, back_on_list, updated, already_needed or already_there (nothing to change). Leave aisle out and it is picked from the name.",
      inputSchema: {
        name: z.string().min(1),
        aisle: AISLE.optional(),
        quantity: z.number().optional(),
        unit: z.string().optional(),
        status: z.enum(GROCERY_STATUSES).optional(),
        notes: z.string().optional(),
        price_cents: z.number().int().nonnegative().optional(),
        shelf_life_days: z.number().int().nonnegative().optional(),
        expiry_date: z.string().optional(),
        is_essential: z.boolean().optional(),
        private: z.boolean().optional(),
      },
    },
    async ({ name, aisle, quantity, unit, status, notes, price_cents, shelf_life_days, expiry_date, is_essential, private: isPrivate }) => {
      const asked = status ?? "needed";
      const today = asked === "bought" ? await personToday(admin, userId) : undefined;
      const aisleId = aisle === undefined ? null : groceryAisleId(aisle, await fetchCustomAisles(admin, groupId));
      // Like the app's quick add: the list keeps every item, so a name already
      // there changes instead of being added twice. "Just for me" never takes
      // over the item everyone shares.
      const items = (await db.rows<GroceryItem>("grocery_items")).filter((i) => isPrivate === undefined || !!i.private === isPrivate);
      const existing = matchGrocery(name, items);
      if (existing) {
        const given = { aisle: aisleId ?? undefined, quantity, unit, notes, price_cents, shelf_life_days, expiry_date, is_essential };
        const changed = Object.entries(given).filter(([key, value]) => value !== undefined && value !== (existing[key as keyof GroceryItem] ?? null));
        const patch: Record<string, unknown> = Object.fromEntries(changed);
        const moved = existing.status !== asked;
        if (moved) Object.assign(patch, groceryStatusPatch(asked, { today, priceCents: price_cents ?? existing.price_cents }));
        const same = { id: existing.id, name: existing.name };
        if (Object.keys(patch).length === 0) return ok({ outcome: asked === "needed" ? "already_needed" : "already_there", ...same });
        const was = groceryWas(existing, [...(moved ? ["status"] : []), ...changed.map(([key]) => key)]);
        await db.update("grocery_items", existing.id, patch);
        return ok({ outcome: moved && asked === "needed" ? "back_on_list" : "updated", ...same, was });
      }
      const row = {
        ...buildNeededGroceryItem({
          groupId,
          name: name.trim(),
          recipeNote: "",
          recipeSourceId: "",
          createdBy: userId,
          quantity: quantity ?? null,
          unit: unit ?? null,
          status: asked,
          aisle: aisleId,
          library: aisleId ? undefined : buildLibraryMap(await fetchItemLibrary(admin, groupId)),
        }),
        ...groceryStatusPatch(asked, { today, priceCents: price_cents }),
        recipe_note: null,
        recipe_source_id: null,
        notes: notes ?? null,
        assigned_to: isPrivate ? userId : null,
        private: isPrivate ?? false,
        expiry_date: expiry_date ?? null,
        shelf_life_days: shelf_life_days ?? null,
        price_cents: price_cents ?? null,
        is_essential: is_essential ?? false,
      };
      await db.insert("grocery_items", row);
      return ok({ ...row, outcome: "added" });
    },
    null,
  );

  tool(
    "update_grocery_item",
    {
      description:
        "Update fields on an existing grocery list item (name, aisle, status, quantity, unit, notes, price, shelf life, expiry date, essential flag, private flag). Only the fields provided are changed; omit a field to leave it as-is.",
      inputSchema: {
        grocery_item_id: z.string(),
        name: z.string().min(1).optional(),
        aisle: AISLE.optional(),
        quantity: z.number().nullable().optional(),
        unit: z.string().nullable().optional(),
        status: z.enum(GROCERY_STATUSES).optional(),
        since: SINCE.optional().describe("With status: the day it was got or came home (YYYY-MM-DD), when that was not just now."),
        notes: z.string().nullable().optional(),
        price_cents: z.number().int().nonnegative().nullable().optional(),
        shelf_life_days: z.number().int().nonnegative().nullable().optional(),
        expiry_date: z.string().nullable().optional(),
        is_essential: z.boolean().optional(),
        private: z.boolean().optional(),
      },
    },
    async ({ grocery_item_id, since, ...patch }) => {
      const item = await db.row<GroceryItem>("grocery_items", grocery_item_id);
      if (!item) return fail("Grocery item not found");
      const updates: Record<string, unknown> = {};
      for (const key of [
        "name",
        "aisle",
        "quantity",
        "unit",
        "notes",
        "price_cents",
        "shelf_life_days",
        "expiry_date",
        "is_essential",
        "private",
      ] as const) {
        if (patch[key] !== undefined) updates[key] = patch[key];
      }
      if (patch.aisle !== undefined) {
        const custom = await fetchCustomAisles(admin, groupId);
        const aisle = groceryAisleId(patch.aisle, custom);
        if (!aisle) return fail(`No aisle called "${patch.aisle}". Use one of: ${[...AISLE_ORDER, ...custom.map((a) => a.name)].join(", ")}`);
        updates.aisle = aisle;
      }
      // The same patch as a tap in the app: it stamps the day and restarts the shelf-life clock.
      if (patch.status !== undefined && (patch.status !== item.status || since)) {
        const today = patch.status === "bought" ? await personToday(admin, userId) : undefined;
        const priceCents = patch.price_cents !== undefined ? patch.price_cents : since ? undefined : item.price_cents;
        Object.assign(updates, groceryStatusPatch(patch.status, { today, since, priceCents }));
      }
      if (Object.keys(updates).length > 0) {
        await db.update("grocery_items", grocery_item_id, updates);
      }
      return ok({ ok: true, id: grocery_item_id });
    },
    null,
  );

  tool(
    "delete_grocery_item",
    {
      description: "Soft-delete a grocery list item.",
      inputSchema: { grocery_item_id: z.string() },
    },
    async ({ grocery_item_id }) => {
      const item = await db.row<GroceryItem>("grocery_items", grocery_item_id);
      if (!item) return fail("Grocery item not found");
      await db.remove("grocery_items", grocery_item_id);
      return ok({ ok: true, id: grocery_item_id });
    },
    null,
  );

  return tools;
}
