import { reportError } from "@homeup/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  briefMissing,
  dinnersBrief,
  giftsBrief,
  groceriesBrief,
  moneyBrief,
  weekBrief,
  type CostItem,
  type GiftIdea,
  type HouseholdTask,
  type Occasion,
  stapleKeys,
  addDaysISO,
  type GroceryItem,
  type HelperBrief,
  type MealPlanEntry,
  type ModuleId,
  type Recipe,
  type RecipeIngredient,
  type RecipeStaple,
} from "@homeup/core";
import { todayIn } from "@/lib/meal-plan-server";
import { toolData } from "@/lib/mcp/tool-data";

// A module helper's brief on the server (core module-helpers.ts): the same
// pure function the apps run on their stores, fed from the database with the
// asking person's view (private rows of others left out), so the prompt says
// what the chat shows. In a chat the household shares, nobody's private rows
// go in, since everyone reads the replies. The admin client bypasses RLS, so every read goes
// through toolData, the household tools' privacy door.

export interface HelperBriefContext {
  admin: SupabaseClient;
  groupId: string;
  userId: string;
  enabled: ReadonlySet<ModuleId>;
  timeZone: string;
  now?: Date;
  /** The chat is one the household shares: rows anyone keeps private stay out, the asker's too. */
  shared?: boolean;
}

/** The week's missing ingredients need Recipes and Meals on with Groceries (feature meals.groceries). */
function mealsLinked(enabled: ReadonlySet<ModuleId>): boolean {
  return enabled.has("groceries" as ModuleId) && enabled.has("meals" as ModuleId) && enabled.has("recipes" as ModuleId);
}

/**
 * The asking person's view of the household's rows (HOUP-910): the same
 * privacy door the household tools use, so private rows of others, and in a
 * shared chat anyone's private rows, stay out.
 */
function door(ctx: HelperBriefContext) {
  return toolData(ctx.admin as Parameters<typeof toolData>[0], { groupId: ctx.groupId, userId: ctx.userId, shared: !!ctx.shared });
}

async function groceries(ctx: HelperBriefContext): Promise<HelperBrief> {
  const today = todayIn(ctx.timeZone, ctx.now);
  const linked = mealsLinked(ctx.enabled);
  const last = addDaysISO(today, 6);
  const db = door(ctx);
  const none = Promise.resolve([]);
  const [items, entries, recipes, ingredients, staples] = await Promise.all([
    db.rows<GroceryItem>("grocery_items"),
    linked ? db.rows<MealPlanEntry>("meal_plan_entries", (q) => q.gte("date", today).lte("date", last)) : none,
    linked ? db.rows<Recipe>("recipes") : none,
    linked ? db.rows<RecipeIngredient>("recipe_ingredients") : none,
    linked ? db.rows<RecipeStaple>("recipe_staples") : none,
  ]);
  let missing = null;
  if (linked) {
    const recipesById = new Map(recipes.map((r) => [r.id, r]));
    const ingredientsByRecipe = new Map<string, RecipeIngredient[]>();
    for (const ing of [...ingredients].sort((a, b) => a.position - b.position)) {
      ingredientsByRecipe.set(ing.recipe_id, [...(ingredientsByRecipe.get(ing.recipe_id) ?? []), ing]);
    }
    missing = briefMissing({
      entries,
      today,
      recipesById,
      ingredientsByRecipe,
      groceryItems: items,
      staples: stapleKeys(staples),
    });
  }
  return groceriesBrief({ items, today, missing });
}

/** Cost lines anyone keeps private stay out of a shared chat; the Money brief has no private rows of its own. */
async function money(ctx: HelperBriefContext): Promise<HelperBrief> {
  const items = await door(ctx).rows<CostItem>("cost_items");
  return moneyBrief({ items, today: todayIn(ctx.timeZone, ctx.now) });
}

async function week(ctx: HelperBriefContext): Promise<HelperBrief> {
  const tasks = await door(ctx).rows<HouseholdTask>("household_tasks", (q) => q.eq("done", false));
  return weekBrief({ tasks, today: todayIn(ctx.timeZone, ctx.now), me: ctx.userId });
}

async function dinners(ctx: HelperBriefContext): Promise<HelperBrief | null> {
  if (!ctx.enabled.has("meals" as ModuleId)) return null;
  const today = todayIn(ctx.timeZone, ctx.now);
  const last = addDaysISO(today, 6);
  const db = door(ctx);
  const [entries, recipes] = await Promise.all([
    db.rows<MealPlanEntry>("meal_plan_entries", (q) => q.gte("date", today).lte("date", last)),
    db.rows<Recipe>("recipes"),
  ]);
  return dinnersBrief({ entries, recipes, today });
}

/** Occasions and ideas kept from this person (hidden_from) never count; the Gifts chat is never shared. */
async function gifts(ctx: HelperBriefContext): Promise<HelperBrief> {
  const db = door(ctx);
  const [occasions, ideas] = await Promise.all([db.rows<Occasion>("occasions"), db.rows<GiftIdea>("gift_ideas")]);
  return giftsBrief({
    occasions,
    ideas,
    today: todayIn(ctx.timeZone, ctx.now),
    me: ctx.userId,
  });
}

const BRIEFS: Partial<Record<string, (ctx: HelperBriefContext) => Promise<HelperBrief | null>>> = {
  groceries,
  costs: money,
  household: week,
  recipes: dinners,
  occasions: gifts,
};

/** The helper's brief, or null when it has none or the read fails (the chat goes on without it). */
export async function loadHelperBrief(helper: string, ctx: HelperBriefContext): Promise<HelperBrief | null> {
  const load = BRIEFS[helper];
  if (!load) return null;
  try {
    return await load(ctx);
  } catch (e) {
    reportError("[assistant] helper brief failed", helper, e);
    return null;
  }
}
