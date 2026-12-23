import type { SupabaseClient } from "@supabase/supabase-js";
import {
  agendaFromEvents,
  mealWeekDates,
  type GroceryItem,
  type GroupEvent,
  type MealAgendaItem,
  type MealPlanEntry,
  type ModuleId,
  type Recipe,
  type RecipeIngredient,
} from "@homeup/core";
import { eventsTouching } from "@/lib/mcp/event-times";
import { toolData } from "@/lib/mcp/tool-data";
import { compareStrings } from '@homeup/core';

// The meal plan as the server reads it, for the assistant's meal tools and
// Draft my week: the household's recipes, a week of nights, and (while their
// modules are on) the grocery list and the week's calendar. The admin client
// bypasses RLS, so every read is scoped to the group and the person's view of
// private rows, like the household tools.

export interface MealWeekData {
  weekDates: string[];
  recipes: Recipe[];
  recipesById: Map<string, Recipe>;
  ingredientsByRecipe: Map<string, RecipeIngredient[]>;
  entries: MealPlanEntry[];
  groceryItems: GroceryItem[];
  agenda: MealAgendaItem[];
}

export async function loadMealWeek(
  admin: SupabaseClient,
  input: { userId: string; groupId: string; weekStart: string; timeZone: string; enabled: ReadonlySet<ModuleId>; /** The household reads the answer (its chat, a shared device). */ shared: boolean },
): Promise<MealWeekData> {
  const { userId, groupId, weekStart, timeZone, enabled, shared } = input;
  const weekDates = mealWeekDates(weekStart);
  const from = weekDates[0];
  const to = weekDates[weekDates.length - 1];

  // HOUP-910: through the household tools' privacy door, as this person sees it.
  const db = toolData(admin as Parameters<typeof toolData>[0], { userId, groupId, shared });
  const [recipeRows, ingredientRows, entries, groceryItems, events] = await Promise.all([
    db.rows<Recipe>("recipes", (q) => q.eq("draft", false)),
    db.rows<RecipeIngredient>("recipe_ingredients"),
    db.rows<MealPlanEntry>("meal_plan_entries", (q) => q.gte("date", from).lte("date", to)),
    enabled.has("groceries") ? db.rows<GroceryItem>("grocery_items") : Promise.resolve([] as GroceryItem[]),
    enabled.has("calendar")
      ? db.rows<GroupEvent>("events", (q) => eventsTouching(q, from, to))
      : Promise.resolve([] as GroupEvent[]),
  ]);

  const recipes = [...recipeRows].sort((a, b) => compareStrings(a.title, b.title));
  const recipesById = new Map(recipes.map((r) => [r.id, r]));
  const ingredientsByRecipe = new Map<string, RecipeIngredient[]>();
  for (const ing of [...ingredientRows].sort((a, b) => a.position - b.position)) {
    if (!recipesById.has(ing.recipe_id)) continue;
    ingredientsByRecipe.set(ing.recipe_id, [...(ingredientsByRecipe.get(ing.recipe_id) ?? []), ing]);
  }
  const agenda = agendaFromEvents(events, from, to, timeZone);
  return {
    weekDates,
    recipes,
    recipesById,
    ingredientsByRecipe,
    entries,
    groceryItems,
    agenda,
  };
}
