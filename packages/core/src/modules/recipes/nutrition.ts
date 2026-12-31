// A recipe's numbers for one serving: kcal, protein, carbs and fat, and where
// they came from: the recipe's own page, an estimate from the ingredients, or
// the person. The Assistant never replaces a person's own numbers unasked.
import { formatNumber } from '../../locale';
import type { Recipe, RecipeIngredient } from '../../types';

export type NutritionSource = 'page' | 'estimate' | 'hand';

export interface RecipeNutrition {
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  from: NutritionSource;
  /** What an estimate was worked out from (nutritionBasis), to see that the ingredients changed since. */
  basis?: string;
}

/** The four numbers, in the order the card shows them. `max` is for one serving. */
export const NUTRITION_FIELDS = [
  { id: 'kcal', label: 'Energy', unit: 'kcal', max: 5000, chip: (n: string) => `${n} kcal` },
  { id: 'protein_g', label: 'Protein', unit: 'g', max: 500, chip: (n: string) => `${n} g protein` },
  { id: 'carbs_g', label: 'Carbs', unit: 'g', max: 500, chip: (n: string) => `${n} g carbs` },
  { id: 'fat_g', label: 'Fat', unit: 'g', max: 500, chip: (n: string) => `${n} g fat` },
] as const;

export type NutritionField = (typeof NUTRITION_FIELDS)[number]['id'];
export type NutritionNumbers = Pick<RecipeNutrition, NutritionField>;

const SOURCES: readonly NutritionSource[] = ['page', 'estimate', 'hand'];

const num = (value: unknown, max: number): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : null;
};

/** Whole numbers in range, or null for one that is missing or cannot be right. Null when there is nothing to show; a page that prints 0 for all four has no numbers. */
export function cleanNutrition(value: unknown, from?: NutritionSource): RecipeNutrition | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const source = from ?? SOURCES.find((s) => s === v.from) ?? 'estimate';
  const [kcal, protein_g, carbs_g, fat_g] = NUTRITION_FIELDS.map((f) => num(v[f.id], f.max));
  if (!kcal && !protein_g && !carbs_g && !fat_g) return null;
  return { kcal: kcal || null, protein_g, carbs_g, fat_g, from: source, ...(typeof v.basis === 'string' ? { basis: v.basis } : {}) };
}

/** A short mark of the servings and the ingredient lines. */
export function nutritionBasis(servings: number | null | undefined, ingredients: readonly Pick<RecipeIngredient, 'name' | 'quantity' | 'unit'>[]): string {
  const text = [servings ?? '', ...ingredients.map((i) => `${i.quantity ?? ''} ${i.unit ?? ''} ${i.name.trim().toLowerCase()}`).sort()].join('|');
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** An estimate marked with what it was worked out from; other numbers as they are. */
export function withBasis(n: RecipeNutrition, servings: number | null | undefined, ingredients: Parameters<typeof nutritionBasis>[1]): RecipeNutrition {
  return n.from === 'estimate' ? { ...n, basis: nutritionBasis(servings, ingredients) } : n;
}

export interface NutritionCard {
  title: string;
  /** Where the numbers came from, beside the title. */
  note: string;
  chips: string[];
}

const NOTES: Record<NutritionSource, string> = { page: 'From the recipe', estimate: 'Estimate', hand: 'Your numbers' };

/** The "Per serving" card, or null with nothing to show. */
export function nutritionCard(recipe: Pick<Recipe, 'nutrition' | 'servings'>, ingredients: readonly RecipeIngredient[]): NutritionCard | null {
  const n = cleanNutrition(recipe.nutrition);
  if (!n) return null;
  const old = n.from === 'estimate' && !!n.basis && n.basis !== nutritionBasis(recipe.servings, ingredients);
  return {
    title: 'Per serving',
    note: old ? 'Estimate, before your changes' : NOTES[n.from],
    chips: NUTRITION_FIELDS.flatMap((f) => (n[f.id] == null ? [] : [f.chip(formatNumber(n[f.id]!))])),
  };
}

/**
 * What a field holds while a person types: up to four digits, and a decimal for
 * grams. Null for a number over the field's limit, which the field does not take.
 * Energy goes over a thousand, so a comma or dot in it is no decimal there.
 */
export function typedAmount(text: string, max: number): string | null {
  const typed = max >= 1000 ? text.replace(/[.,]\d{1,2}$/, '').replace(/\D/g, '').slice(0, 5) : /^\d{0,4}(?:\.\d?)?/.exec(text.replace(/[^\d.,]/g, '').replace(',', '.'))![0];
  return Number(typed) > max ? null : typed;
}

/** The number a line starts with: "2", "1.5", "1/2", "1 ½". */
function leadingAmount(line: string): number | null {
  const m = /^\s*(?:(\d+)\s+)?(\d+)\/(\d+)|^\s*(\d+(?:[.,]\d+)?)/.exec(line.replace(/[¼-¾⅐-⅞]/g, (c) => ` ${c.normalize('NFKD').replace('\u2044', '/')}`));
  if (!m) return null;
  return m[4] ? Number(m[4].replace(',', '.')) : Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]);
}

/** An ingredient's line with its amount, once: the line as written often starts with it ("2 cups arborio rice"). */
export function ingredientLine({ name, quantity, unit }: Pick<RecipeIngredient, 'name' | 'quantity' | 'unit'>): string {
  const written = leadingAmount(name);
  const there = quantity == null ? written != null : written != null && Math.abs(written - quantity) < 0.01;
  return there ? name.trim() : [quantity, unit, name.trim()].filter((v) => v != null && v !== '').join(' ');
}

// "640", "52.4", "1,240", "1 240".
const NUMBER = String.raw`\d{1,3}(?:[ ,\u00a0\u202f]\d{3})+(?:\.\d+)?(?!\d)|\d+(?:[.,]\d+)?`;
const GRAMS = new RegExp(`(${NUMBER})\\s*(mg|milligram)?`, 'i');
const energyIn = (unit: string) => [new RegExp(`(${NUMBER})\\s*(?:${unit})`, 'i'), new RegExp(`(?:${unit})[a-z]*\\W{0,3}(${NUMBER})`, 'i')];
const KCAL = energyIn('k?cal');
const KJ = energyIn('kj|kilojoule');
const BARE = new RegExp(`(${NUMBER})`);
const toNumber = (text: string) => Number(text.replace(/[ ,\u00a0\u202f](?=\d{3}(?!\d))/g, '').replace(',', '.'));

/** Grams out of a page's text ("46 g", "900 mg"). */
function grams(value: unknown): number | null {
  if (typeof value === 'number') return value;
  const m = GRAMS.exec(typeof value === 'string' ? value : '');
  return m && toNumber(m[1]) / (m[2] ? 1000 : 1);
}

/** kcal out of a page's text ("640 kcal", "2,677 kJ"). */
function energy(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return null;
  // "1.240 kcal" has a dot between the thousands: nobody gives energy to a thousandth.
  const text = value.replace(/\b(\d{1,2})\.(\d{3})\b/g, '$1$2');
  const inUnit = (forms: RegExp[]) => forms.map((re) => re.exec(text)).find(Boolean)?.[1];
  const kcal = inUnit(KCAL);
  if (kcal) return toNumber(kcal);
  const kj = inUnit(KJ);
  if (kj) return toNumber(kj) / 4.184;
  const bare = BARE.exec(text);
  return bare && toNumber(bare[1]);
}

/** schema.org NutritionInformation, which is for one serving. */
export function nutritionFromSchema(value: unknown): RecipeNutrition | null {
  const o = Array.isArray(value) ? value[0] : value;
  if (!o || typeof o !== 'object') return null;
  const v = o as Record<string, unknown>;
  // Some pages give the numbers for 100 g here, which is no serving.
  if (Object.values(v).some((text) => typeof text === 'string' && /(?:\bper|\/|\bpro|\bpour)\s*100\s*(?:g|ml)/i.test(text))) return null;
  return cleanNutrition(
    {
      kcal: energy(v.calories),
      protein_g: grams(v.proteinContent),
      carbs_g: grams(v.carbohydrateContent),
      fat_g: grams(v.fatContent),
    },
    'page',
  );
}
