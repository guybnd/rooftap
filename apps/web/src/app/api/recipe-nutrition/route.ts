import { aiReadRoute } from "@/lib/ai/read-route";
import { estimateNutrition } from "@/lib/ai/nutrition";
import { refuse } from "@/lib/api-route";

// Calories, protein, carbs and fat for one serving of a recipe, worked out
// from its ingredient lines. It saves nothing: the person sees the numbers in
// the recipe's sheet first.
export const maxDuration = 60;

export const POST = aiReadRoute("recipe", { modules: ["recipes"] }, async ({ read, json }) => {
  const { title, servings, ingredients } = await json<{ title?: unknown; servings?: unknown; ingredients?: unknown }>();
  const lines = (Array.isArray(ingredients) ? ingredients : []).filter((l): l is string => typeof l === "string" && !!l.trim()).slice(0, 100);
  if (!lines.length) return refuse(400, "The recipe has no ingredients yet");
  const serves = typeof servings === "number" && servings > 0 && servings <= 100 ? servings : null;
  const numbers = await read((key) => estimateNutrition({ title: typeof title === "string" ? title : "", servings: serves, ingredients: lines }, key));
  return numbers ?? refuse(422, "Could not work the numbers out from these ingredients.");
});
