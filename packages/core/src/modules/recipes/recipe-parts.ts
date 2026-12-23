// What the web and phone screens of Recipes share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { GroceryItem, Recipe, RecipeIngredient } from '../../types';
import { ingredientMatchKey, itemMatchLibrary, methodMeta, recipeCuisines, trimQty, type RecipeShoppingLine } from './recipes';
import { ingredientScanMatch, stapleKeys, type ScanMatchRow } from './scan-match';

export function upperFirst(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** "Baking, Italian": the method when one is set, then the cuisines. */
export function recipeKindLine(recipe: Recipe): string {
  return [...(recipe.method ? [methodMeta(recipe.method).label] : []), ...recipeCuisines(recipe).map(upperFirst)].join(', ');
}

/** "2 cup" on an ingredient's row: the unit alone when there is no number. */
export function ingredientAmount({ quantity, unit }: Pick<RecipeIngredient, 'quantity' | 'unit'>): string {
  if (quantity == null) return unit ?? '';
  return `${trimQty(quantity)}${unit ? ` ${unit}` : ''}`;
}

/** "2 count blood orange, 9 tbsp blood orange juice": each recipe line behind the row. */
export function shoppingLineDetail(line: RecipeShoppingLine): string {
  return line.ingredients
    .map((i) => [i.quantity != null ? trimQty(i.quantity) : null, i.unit, i.name].filter(Boolean).join(' '))
    .join(', ');
}

export const INGREDIENT_STATUS_META: Record<GroceryItem['status'], { label: string; className: string }> = {
  have: { label: 'Have', className: 'text-primary' },
  needed: { label: 'Need', className: 'text-warning' },
  bought: { label: 'Got', className: 'text-success' },
};

export function missingPreview(names: string[]): string {
  const shown = names.slice(0, 4).join(', ');
  return names.length > 4 ? `${shown} and ${names.length - 4} more` : shown;
}

// Draft review (HOUP-153): during a scanned-draft review (recipe?.draft === true) only, each row's match
// state is computed LIVE from the reactive `ingredients`/`allIngredients` props —
// NOT from local `form.rows`, which only mirrors an unsaved name/qty/unit draft
// and won't reactively reflect a direct store write (Accept).
export type IngredientReviewState =
  | { kind: 'silent' }
  | { kind: 'suggestion'; candidate: { name: string } }
  | { kind: 'new' }
  | { kind: 'staple' };

export const DEFAULT_STAPLE_KEYS = stapleKeys([]);

export interface RecipeFormRow {
  key: string;
  id?: string; // set for rows that already exist (edit)
  name: string;
  /** Linked canonical grocery item — round-tripped so a full-recipe edit save
   *  doesn't silently drop an existing link. Re-pick/unlink lives in the
   *  ingredient quick-editor, not this form. */
  itemName: string | null;
  quantity: number | null;
  unit: string;
}

/** A new row's item name: what to buy, not the whole line. */
export function scanFreshName(r: ScanMatchRow): string {
  return r.match.kind === 'new' ? r.match.item : ingredientMatchKey(r.ingredient);
}

export function scanDotClass(r: ScanMatchRow): string {
  if (r.grocery?.status === 'have') return 'bg-success';
  if (r.grocery?.status === 'needed') return 'bg-warning';
  return 'bg-muted-foreground/40';
}

export function scanStatusWord(r: ScanMatchRow): string {
  if (r.grocery?.status === 'have') return ', have it';
  if (r.grocery?.status === 'needed') return ', on the list';
  return '';
}

/** Example asks for an empty sheet; tapping one sends it. */
export const COOK_SUGGESTIONS = ['What can I use instead?', 'Make it for 2', 'Add what I am missing to the list'];

export type TimerRingTone = 'running' | 'paused' | 'done' | 'idle';

/** One ingredient as the recipe parser returns it. */
export interface ParsedRecipeIngredient {
  name: string;
  /** The canonical grocery item this ingredient would be bought as. */
  item: string;
  quantity?: number;
  unit?: string;
}

export interface CaptureRecipeResult {
  recipe: Recipe;
  ingredients: RecipeIngredient[];
}

export function ingredientReviewState(
  ing: RecipeIngredient,
  groceryItems: GroceryItem[],
  allIngredients: RecipeIngredient[],
  staples: ReadonlySet<string>,
  aliases: ReadonlyMap<string, string>,
): IngredientReviewState {
  // Recipes v2 R5: the same classifier as the match step, so staples and
  // taught names agree with it.
  const m = ingredientScanMatch(ing, { library: itemMatchLibrary(groceryItems, allIngredients), staples, aliases });
  if (m.kind === 'staple') return { kind: 'staple' };
  if (m.kind === 'matched') return { kind: 'silent' };
  if (m.kind === 'check') return { kind: 'suggestion', candidate: { name: m.item } };
  return { kind: 'new' };
}
