import { z } from "zod";
import {
  focusLink,
  itemLink,
  allCookTimers,
  assistantTimer,
  buildCookSession,
  clampStep,
  cookTimers,
  recipeSteps,
  startTimer,
  stepIngredients,
  timerRemainingMs,
  timerState,
  type CookSession,
  aliasMap,
  isStaple,
  stapleKeys,
  type IngredientAlias,
  type RecipeStaple,
  buildLibraryMap,
  fetchItemLibrary,
  recipeLineWrite,
  recipeShoppingLines,
  sharedNeed,
  ingredientMatchKey,
  matchIngredientToGrocery,
  norm,
  recipeCuisines,
  stepsFromInstructions,
  type GroceryItem,
  type Recipe,
  type RecipeIngredient,
  buildRecipe,
  buildRecipeIngredient,
  methodFields,
  newStep,
  type RecipeMethod,
  cleanNutrition,
  withBasis,
} from "@homeup/core";
import { basic, fail, ok, toolRegistrar, type HouseholdTool, type HouseholdToolContext } from "../tool-kit";
import { type ToolData } from "../tool-data";
import { groceryWas } from "./groceries-tools";
import { copyRecipePhoto, removeStoredRecipePhoto } from "@/lib/recipe-photo-server";

// Recipes and cooking: "what can I cook", saving a recipe, putting its
// ingredients on the list, and cook mode's steps and timers. A cook is the
// person's own (cook_sessions, tool-data.ts).

/**
 * Recipes scan match: the household's staples (never on the list) and the
 * names it taught the match step, so the tools agree with the app.
 */
export async function loadRecipeMatch(db: ToolData) {
  const [stapleRows, aliasRows] = await Promise.all([
    db.rows<RecipeStaple>("recipe_staples"),
    db.rows<IngredientAlias>("ingredient_aliases"),
  ]);
  return { staples: stapleKeys(stapleRows), aliases: aliasMap(aliasRows) };
}

/** One serving's numbers, as save_recipe and set_recipe_nutrition take them. */
const NUTRITION = {
  kcal: z.number().nonnegative().max(5000).nullish(),
  protein_g: z.number().nonnegative().max(500).nullish(),
  carbs_g: z.number().nonnegative().max(500).nullish(),
  fat_g: z.number().nonnegative().max(500).nullish(),
};

/** A recipe's numbers for a tool's answer. */
function nutritionOf(recipe: Recipe) {
  const n = cleanNutrition(recipe.nutrition);
  return n ? { per_serving: { ...basic(n, ["kcal", "protein_g", "carbs_g", "fat_g"] as const), from: n.from === "hand" ? "person" : n.from } } : {};
}

export function recipesTools(ctx: HouseholdToolContext): HouseholdTool[] {
  const { userId, enabled, deviceId, admin, mayFetchPhoto } = ctx;
  const { tools, tool, db, groupId } = toolRegistrar(ctx);

  /** Copies a page's picture onto a recipe; a note for the result, never a reason to fail the save. */
  const attachPhoto = async (recipeId: string, url: string | undefined): Promise<Record<string, string>> => {
    if (!url) return {};
    if (!groupId || !mayFetchPhoto?.(url)) return { photo: "Not added: only a picture link from a page you read can be used." };
    const copied = await copyRecipePhoto(admin, groupId, recipeId, url);
    if ("error" in copied) return { photo: `Not added: ${copied.error}` };
    try {
      await db.update("recipes", recipeId, { photo_path: copied.path });
    } catch {
      await removeStoredRecipePhoto(admin, groupId, copied.path);
      return { photo: "Not added: this server can't keep recipe pictures yet." };
    }
    return { photo: "added" };
  };

  const liveRecipe = (recipeId: string) => db.row<Recipe>("recipes", recipeId);
  const myCooks = () => db.rows<CookSession>("cook_sessions");

  tool(
    "get_recipes",
    {
      description:
        "The household's saved recipes. With no arguments, a short list (title, cuisines, method, times, ingredient names). Pass query to filter by a word in the title, a cuisine or an ingredient. Pass recipe_id for one recipe in full: ingredients with quantities, and the steps. per_serving is one serving's calories (kcal), protein, carbs and fat, with where they came from: the recipe's page, an estimate, or the person. to_try marks a recipe tagged To try (an idea nobody has cooked yet).",
      inputSchema: {
        query: z.string().optional(),
        recipe_id: z.string().optional(),
      },
    },
    async ({ query, recipe_id }) => {
      const recipes = await db.rows<Recipe>("recipes", (q) =>
        recipe_id ? q.eq("draft", false).eq("id", recipe_id) : q.eq("draft", false),
      );
      if (recipe_id && recipes.length === 0) return fail("Recipe not found");
      const ids = recipes.map((r) => r.id);
      const ingredientRows = ids.length ? await db.rows<RecipeIngredient>("recipe_ingredients", (q) => q.in("recipe_id", ids)) : [];
      const byRecipe = new Map<string, RecipeIngredient[]>();
      for (const ing of ingredientRows.sort((a, b) => a.position - b.position)) {
        byRecipe.set(ing.recipe_id, [...(byRecipe.get(ing.recipe_id) ?? []), ing]);
      }
      if (recipe_id) {
        const recipe = recipes[0];
        const full = {
          ...basic(recipe, ["id", "title", "method", "servings", "prep_minutes", "cook_minutes", "source"] as const),
          cuisines: recipeCuisines(recipe),
          ingredients: (byRecipe.get(recipe.id) ?? []).map((i) => basic(i, ["name", "quantity", "unit"] as const)),
          steps: stepsFromInstructions(recipe.instructions),
          ...nutritionOf(recipe),
          ...(recipe.to_try ? { to_try: true } : {}),
          link: itemLink("recipe", recipe.id),
        };
        return ok(full);
      }
      const q = norm(query);
      const rows = recipes
        .map((r) => ({
          ...basic(r, ["id", "title", "method", "servings", "prep_minutes", "cook_minutes"] as const),
          cuisines: recipeCuisines(r),
          ingredients: (byRecipe.get(r.id) ?? []).map((i) => i.name),
          ...nutritionOf(r),
          ...(r.to_try ? { to_try: true } : {}),
          link: itemLink("recipe", r.id),
        }))
        .filter((r) => !q || [r.title ?? "", ...r.cuisines, ...r.ingredients].some((s) => norm(s).includes(q)))
        .sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
      return ok(rows);
    },
  );

  tool(
    "save_recipe",
    {
      description:
        "Recipes: save a new recipe to the household's book, from what the person typed or pasted, or from a web page read_page opened (use its `recipe` as it is, with the page link as source_url and its image as photo_url). ingredients each have the line as written (name, e.g. \"2 cups arborio rice\"), and when you can tell them, the plain grocery item (item, e.g. \"arborio rice\"), quantity and unit. steps are the method, one per entry, with times written out in the text (\"simmer for 10 minutes\") so they become timers. nutrition is one serving's numbers: the page's own (its recipe's nutrition, with estimate false), else your careful estimate from the ingredients and servings (estimate true). Check get_recipes first so you don't save the same one twice. Leave to_try off by default: a recipe the person asks you to save goes in the main book. Set to_try (the To try tag) only when the person says in words that it is something to try later. In your reply, say where it went (the result's saved_to) and give its link.",
      inputSchema: {
        title: z.string().min(1).max(200),
        ingredients: z
          .array(
            z.object({
              name: z.string().min(1).max(300),
              item: z.string().max(100).optional(),
              quantity: z.number().positive().optional(),
              unit: z.string().max(30).optional(),
            }),
          )
          .max(100),
        steps: z.array(z.string().min(1).max(2000)).max(100).optional(),
        servings: z.number().int().positive().max(100).optional(),
        prep_minutes: z.number().int().nonnegative().max(2880).optional(),
        cook_minutes: z.number().int().nonnegative().max(2880).optional(),
        cuisines: z.array(z.string().max(40)).max(8).optional(),
        method: z.enum(["cooking", "baking", "roasting", "other"]).optional(),
        source_url: z.string().url().optional(),
        photo_url: z.string().url().max(2000).optional(),
        nutrition: z.object({ ...NUTRITION, estimate: z.boolean() }).nullish(),
        to_try: z.boolean().optional(),
      },
    },
    async (args) => {
      const existing = await db.rows<Recipe>("recipes");
      const same = existing.find((r) => norm(r.title) === norm(args.title));
      if (same) return fail(`There's already a recipe called ${same.title} (id ${same.id}).`);
      const recipe = buildRecipe({
        groupId: groupId,
        title: args.title,
        cuisines: args.cuisines ?? [],
        method: (args.method ?? null) as RecipeMethod | null,
        instructions: null,
        servings: args.servings ?? null,
        prepMinutes: args.prep_minutes ?? null,
        cookMinutes: args.cook_minutes ?? null,
        source: args.source_url ?? null,
        sourceType: args.source_url ? "url" : "manual",
        toTry: args.to_try,
        addedVia: "assistant",
        createdBy: userId,
      });
      // Structured steps, so the timers each step's text names ("simmer 10 minutes") are ready in cook mode.
      const steps = (args.steps ?? []).map(newStep).filter((st) => st.text);
      const ingredients = args.ingredients.map((i, position) =>
        buildRecipeIngredient({
          recipeId: recipe.id,
          groupId: groupId,
          name: i.name,
          itemName: i.item ?? null,
          quantity: i.quantity ?? null,
          unit: i.unit ?? null,
          position,
        }),
      );
      const numbers = cleanNutrition(args.nutrition, args.nutrition?.estimate ? "estimate" : "page");
      const nutrition = numbers ? withBasis(numbers, recipe.servings, ingredients) : null;
      const row = { ...recipe, ...methodFields(steps, true), ...(nutrition ? { nutrition } : {}) };
      try {
        await db.insert("recipes", row);
      } catch (e) {
        // A server whose database predates one of these columns saves without it.
        const text = String((e as Error).message);
        if (!text.includes("added_via") && !text.includes("nutrition")) throw e;
        const { added_via: _via, nutrition: _numbers, ...rest } = row;
        await db.insert("recipes", rest);
      }
      if (ingredients.length) {
        await db.insert("recipe_ingredients", ingredients);
      }
      const photo = await attachPhoto(recipe.id, args.photo_url);
      return ok({
        ok: true,
        id: recipe.id,
        title: recipe.title,
        ingredients: ingredients.length,
        steps: steps.length,
        ...photo,
        timers: steps.reduce((n, st) => n + st.timers.length, 0),
        ...(recipe.to_try ? { to_try: true } : {}),
        saved_to: recipe.to_try ? "Recipes, tagged To try" : "Recipes",
        link: itemLink("recipe", recipe.id),
      });
    },
    null,
  );

  tool(
    "set_recipe_steps",
    {
      description:
        "Recipes: replace a saved recipe's method with these steps, one per entry, in order. Use it to add steps to a recipe that has none, or to change, split, reorder or remove steps: read the current steps with get_recipe_steps first and send the whole new list. Timers are found in each step's text (\"simmer for 10 minutes\"), so write times out in the text.",
      inputSchema: {
        recipe_id: z.string(),
        steps: z.array(z.string().min(1).max(2000)).max(100),
      },
    },
    async ({ recipe_id, steps }) => {
      const recipe = await liveRecipe(recipe_id);
      if (!recipe) return fail("Recipe not found");
      const next = steps.map(newStep).filter((s) => s.text);
      await db.update("recipes", recipe_id, methodFields(next, true));
      return ok({
        ok: true,
        id: recipe_id,
        title: recipe.title,
        steps: next.length,
        timers: next.reduce((n, s) => n + s.timers.length, 0),
        link: itemLink("recipe", recipe_id),
      });
    },
    null,
  );

  tool(
    "set_recipe_nutrition",
    {
      description:
        "Recipes: set one serving's calories (kcal), protein, carbs and fat on a saved recipe. from says where the numbers come from: person (they told you the numbers), page (the recipe's own page gives them) or estimate (you worked them out from its ingredients and servings: read the recipe with get_recipes first). Numbers the person set stay: only from person replaces those. To change one number, send all four. remove takes the numbers off.",
      inputSchema: {
        recipe_id: z.string(),
        ...NUTRITION,
        from: z.enum(["person", "page", "estimate"]).optional(),
        remove: z.boolean().optional(),
      },
    },
    async ({ recipe_id, from, remove, ...numbers }) => {
      const recipe = await liveRecipe(recipe_id);
      if (!recipe) return fail("Recipe not found");
      if (remove) {
        await db.update("recipes", recipe_id, { nutrition: null });
        return ok({ ok: true, id: recipe_id, title: recipe.title, per_serving: "removed", link: itemLink("recipe", recipe_id) });
      }
      if (!from) return fail("Say where the numbers come from: person, page or estimate.");
      const next = cleanNutrition(numbers, from === "person" ? "hand" : from);
      if (!next) return fail("Pass at least one number.");
      if (from !== "person" && cleanNutrition(recipe.nutrition)?.from === "hand") return fail("The person set these numbers themselves. Ask before you change them.");
      const lines = from === "estimate" ? await db.rows<RecipeIngredient>("recipe_ingredients", (q) => q.eq("recipe_id", recipe_id)) : [];
      const nutrition = withBasis(next, recipe.servings, lines);
      await db.update("recipes", recipe_id, { nutrition });
      return ok({ ok: true, id: recipe_id, title: recipe.title, ...nutritionOf({ ...recipe, nutrition }), link: itemLink("recipe", recipe_id) });
    },
    null,
  );

  tool(
    "set_recipe_photo",
    {
      description:
        "Recipes: change or remove a saved recipe's picture. photo_url is a picture link from a page you opened with read_page (its recipe's image) or one the person sent; remove takes the picture off. People can also take or pick a picture themselves on the recipe.",
      inputSchema: {
        recipe_id: z.string(),
        photo_url: z.string().url().max(2000).optional(),
        remove: z.boolean().optional(),
      },
    },
    async ({ recipe_id, photo_url, remove }) => {
      const recipe = await liveRecipe(recipe_id);
      if (!recipe) return fail("Recipe not found");
      const old = recipe.photo_path ?? null;
      if (remove) {
        if (!old) return ok({ ok: true, id: recipe_id, photo: "none" });
        await db.update("recipes", recipe_id, { photo_path: null });
        await removeStoredRecipePhoto(admin, groupId, old);
        return ok({ ok: true, id: recipe_id, photo: "removed", link: itemLink("recipe", recipe_id) });
      }
      if (!photo_url) return fail("Pass photo_url, or remove: true.");
      const result = await attachPhoto(recipe_id, photo_url);
      if (result.photo !== "added") return fail(result.photo ?? "Not added.");
      if (old) await removeStoredRecipePhoto(admin, groupId, old);
      return ok({ ok: true, id: recipe_id, title: recipe.title, photo: "changed", link: itemLink("recipe", recipe_id) });
    },
    null,
  );

  tool(
    "add_recipe_to_groceries",
    {
      description:
        "Put a recipe's ingredients on the grocery list. Ingredients already on the list as needed, or in stock (have or bought), are left alone unless include_stocked is true. Household staples (salt, oil and the like) never go on the list. The result says which were added and which were skipped.",
      inputSchema: {
        recipe_id: z.string(),
        include_stocked: z.boolean().optional(),
      },
    },
    async ({ recipe_id, include_stocked }) => {
      if (!enabled.has("groceries")) return fail("The Groceries module is off for this household");
      const recipe = await liveRecipe(recipe_id);
      if (!recipe) return fail("Recipe not found");
      const [ingredientRows, groceries, { staples, aliases }] = await Promise.all([
        db.rows<RecipeIngredient>("recipe_ingredients", (q) => q.eq("recipe_id", recipe_id)),
        db.rows<GroceryItem>("grocery_items"),
        loadRecipeMatch(db),
      ]);
      const ingredients = ingredientRows.sort((a, b) => a.position - b.position);
      const skipped: { name: string; reason: string }[] = [];
      const skip = (name: string, reason: string) => {
        if (!skipped.some((s) => s.name === name && s.reason === reason)) skipped.push({ name, reason });
      };
      const wanted: RecipeIngredient[] = [];
      for (const ing of ingredients) {
        const own = ingredientMatchKey(ing);
        // A name the household taught ("arborio rice" is our "Risotto rice").
        const key = aliases.get(norm(own)) ?? own;
        const match = matchIngredientToGrocery(key, groceries);
        if ([own, key, ing.name].some((n) => isStaple(n, staples))) skip(own, "staple");
        else if (match?.status === "needed") skip(key, "already on the list");
        else if (match && !include_stocked) skip(key, "in stock");
        else wanted.push({ ...ing, item_name: key });
      }
      // The app's own fold (recipeShoppingLines): an ingredient named twice is one row with both amounts.
      const lines = recipeShoppingLines(wanted, groceries, recipe.title, staples, include_stocked);
      const library = lines.some((l) => !l.match) ? buildLibraryMap(await fetchItemLibrary(admin, groupId)) : undefined;
      // Each grocery it put on the list, so the chat can show and open them, and what a stocked one was, for Undo.
      const items: { id: string; module: "groceries"; link: string; outcome: string; was?: Record<string, unknown> }[] = [];
      for (const line of lines) {
        const write = recipeLineWrite(line, { groupId, recipeId: recipe.id, createdBy: userId, library });
        const id = write.kind === "patch" ? write.id : write.item.id;
        const outcome = line.match ? { outcome: "back_on_list", was: groceryWas(line.match, ["status"]) } : { outcome: "added" };
        if (write.kind === "patch") await db.update("grocery_items", id, write.patch);
        else {
          const { quantity, unit } = sharedNeed([{ ingredients: line.ingredients, title: recipe.title }]);
          await db.insert("grocery_items", { ...write.item, quantity, unit });
        }
        items.push({
          id,
          module: "groceries",
          link: focusLink("grocery", id),
          ...outcome,
        });
      }
      const added = lines.map((l) => l.name);
      return ok({ recipe: recipe.title, added, skipped, items });
    },
    null,
  );

  tool(
    "get_recipe_steps",
    {
      description:
        "One recipe's method as numbered steps (1-based), each with its timers (label, minutes) and the ingredients it uses, plus the step the person is on if they are cooking it. Use before start_timer, or to answer \"what's next\".",
      inputSchema: { recipe_id: z.string() },
    },
    async ({ recipe_id }) => {
      const recipe = await liveRecipe(recipe_id);
      if (!recipe) return fail("Recipe not found");
      const [ingredients, cooks] = await Promise.all([
        db.rows<RecipeIngredient>("recipe_ingredients", (q) => q.eq("recipe_id", recipe.id)),
        myCooks(),
      ]);
      const steps = recipeSteps(recipe);
      const cook = cooks.find((c) => c.recipe_id === recipe.id);
      return ok({
        recipe_id: recipe.id,
        title: recipe.title,
        servings: recipe.servings,
        ...(cook ? { cooking_step: clampStep(cook.step, steps.length) + 1 } : {}),
        steps: steps.map((st, i) => ({
          step: i + 1,
          text: st.text,
          timers: st.timers.map((t) => ({ label: t.label, minutes: Math.round((t.seconds / 60) * 10) / 10 })),
          ingredients: stepIngredients(st, ingredients).map((ing) => basic(ing, ["name", "quantity", "unit"] as const)),
        })),
      });
    },
    null,
  );

  tool(
    "get_running_cooks",
    {
      description:
        "The recipes the person is cooking right now: each with the step they are on (1-based) and its timers (label, step, state running/paused/done, seconds_left).",
    },
    async () => {
      const cooks = await myCooks();
      const ids = [...new Set(cooks.map((c) => c.recipe_id))];
      const recipeRows = ids.length ? await db.rows<Recipe>("recipes", (q) => q.in("id", ids)) : [];
      const recipes = new Map(recipeRows.map((r) => [r.id, r]));
      const now = Date.now();
      const out = cooks
        .filter((c) => recipes.has(c.recipe_id))
        .map((c) => {
          const recipe = recipes.get(c.recipe_id)!;
          const steps = recipeSteps(recipe);
          return {
            cook_id: c.id,
            recipe_id: recipe.id,
            title: recipe.title,
            step: clampStep(c.step, steps.length) + 1,
            steps: steps.length,
            timers: cookTimers(c).map((t) => ({
              label: t.label,
              step: t.step + 1,
              state: timerState(t, now),
              seconds_left: Math.round(timerRemainingMs(t, now) / 1000),
            })),
          };
        });
      return ok(out);
    },
    null,
  );

  tool(
    "start_timer",
    {
      description:
        "Start a cooking timer on a recipe the person is cooking (it starts cooking the recipe if needed). Pass step (1-based, defaults to the step they are on), and label and/or minutes: a step's own timer is used when the label or minutes match one, else a new timer is added. It rings on the device they asked from, or the one they last started a timer on (rings false: it only shows in the app).",
      inputSchema: {
        recipe_id: z.string(),
        step: z.number().int().min(1).optional(),
        label: z.string().max(40).optional(),
        minutes: z
          .number()
          .positive()
          .max(24 * 60)
          .optional(),
      },
    },
    async ({ recipe_id, step, label, minutes }) => {
      if (!enabled.has("recipes")) return fail("The Recipes module is off for this household");
      const recipe = await liveRecipe(recipe_id);
      if (!recipe) return fail("Recipe not found");
      const cooks = await myCooks();
      const steps = recipeSteps(recipe);
      const existing = cooks.find((c) => c.recipe_id === recipe.id) ?? null;
      const stepIndex = clampStep(step != null ? step - 1 : (existing?.step ?? 0), steps.length);
      const timers = existing ? allCookTimers(existing) : [];
      const pick = assistantTimer(steps[stepIndex], stepIndex, timers, { label, minutes });
      if (!pick) return fail("Say how many minutes: this step has no timer of its own");
      // Rings on the asking device, else on the device the person last started a timer from.
      const startedAt = (t: { endsAt: string | null; seconds: number }) => (t.endsAt ? Date.parse(t.endsAt) - t.seconds * 1000 : 0);
      const lastDevice = cooks
        .flatMap((c) => cookTimers(c))
        .filter((t) => t.deviceId)
        .sort((a, b) => startedAt(b) - startedAt(a))[0]?.deviceId;
      const ringOn = deviceId ?? lastDevice ?? null;
      const next = startTimer(timers, pick, ringOn, Date.now());
      if (existing) await db.update("cook_sessions", existing.id, { timers: next });
      else
        await db.insert("cook_sessions", { ...buildCookSession({ groupId, userId, recipeId: recipe.id }), step: stepIndex, timers: next });
      return ok({
        ok: true,
        recipe: recipe.title,
        step: pick.step + 1,
        label: pick.label,
        minutes: Math.round((pick.seconds / 60) * 10) / 10,
        rings: Boolean(ringOn),
      });
    },
    null,
  );

  return tools;
}
