// The estimate for one serving, and the numbers a recipe photo gives.
import { beforeEach, expect, it, vi } from "vitest";

const parse = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/providers", async (original) => ({ ...(await original<object>()), runStructuredParse: parse }));

import { estimateNutrition } from "./nutrition";
import { parseRecipeFromImages } from "./parser";

const key = { provider: "gemini", apiKey: "k" } as const;
const steak = { kcal: 640.4, protein_g: 46, carbs_g: 52, fat_g: 28 };
beforeEach(() => void parse.mockReset());

it("estimates from the ingredient lines, and gives nothing for no food", async () => {
  parse.mockResolvedValueOnce(steak).mockResolvedValueOnce({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const ask = { title: "Steak", servings: 2, ingredients: ["2 steaks"] };
  expect(await estimateNutrition(ask, key)).toEqual({ ...steak, kcal: 640, from: "estimate" });
  expect(parse.mock.calls[0][1].userText).toBe("Recipe: Steak\nServings: 2\nIngredients:\n- 2 steaks");
  expect(await estimateNutrition(ask, key)).toBeNull();
});

it("tells printed numbers from an estimate in a photo", async () => {
  const page = { title: "Steak", ingredients: [{ name: "2 steaks", item: "steak" }], steps: [] };
  parse.mockResolvedValueOnce({ ...page, nutrition: { ...steak, printed: true } }).mockResolvedValueOnce({ ...page, nutrition: { ...steak, printed: false } }).mockResolvedValueOnce(page);
  expect((await parseRecipeFromImages(["data:"], [], key)).nutrition?.from).toBe("page");
  expect((await parseRecipeFromImages(["data:"], [], key)).nutrition?.from).toBe("estimate");
  expect((await parseRecipeFromImages(["data:"], [], key)).nutrition).toBeUndefined();
});
