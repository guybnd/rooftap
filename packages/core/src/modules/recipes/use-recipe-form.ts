'use client';

// The recipe sheet's logic, for both apps' sheets: the form with its
// ingredient and step rows, the review of a scanned draft (is this row that
// grocery item?), and the quick editor for one ingredient. Each app draws it.

import { useMemo } from 'react';
import type { GroceryItem, PickerOption, Recipe, RecipeIngredient, RecipeMethod } from '../../types';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { recipes$ } from '../../data/stores/recipes-store';
import { useItemForm } from '../../hooks/use-item-form';
import { useModules } from '../../modules-store';
import { DEFAULT_STAPLE_KEYS, ingredientReviewState, type IngredientReviewState, type RecipeFormRow } from './recipe-parts';
import {
  buildRecipe,
  buildRecipeIngredient,
  ingredientMatchKey,
  ingredientNameSuggestions,
  ingredientStatus,
  recipeCuisines,
  UNITS,
} from './recipes';
import { emptyStepRow, methodFields, stepRowsFromRecipe, stepsFromRows, type StepFormRow } from './steps';

const NO_ALIASES: ReadonlyMap<string, string> = new Map();
const UNIT_OPTIONS: PickerOption[] = UNITS.map((u) => ({ value: u.value, primary: u.label }));

/** What a suggested name says about the shopping list. */
const STATUS_NOTE = {
  have: { label: 'have', className: 'text-primary' },
  needed: { label: 'need', className: 'text-warning' },
  bought: { label: 'got', className: 'text-success' },
} as const;

let rowSeq = 0;
const emptyRow = (): RecipeFormRow => ({ key: `row-${rowSeq++}`, name: '', itemName: null, quantity: null, unit: '' });

interface RecipeForm {
  title: string;
  cuisines: string[];
  method: RecipeMethod | null;
  steps: StepFormRow[];
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  source: string;
  rows: RecipeFormRow[];
  /** Where each ingredient stood when the sheet opened, by id. */
  positions: Record<string, number>;
  /** Matches someone said no to, by ingredient id. Kept only while the sheet is open. */
  rejected: string[];
  /** The ingredient in the quick editor. It stays set while the editor slides away. */
  editorId: string | null;
  editorOpen: boolean;
}

function recipeFormFrom(recipe?: Recipe, ingredients: readonly RecipeIngredient[] = []): RecipeForm {
  const rows = ingredients
    .filter((i) => !i.deleted)
    .sort((a, b) => a.position - b.position)
    .map((i) => ({ ...emptyRow(), id: i.id, name: i.name, itemName: i.item_name, quantity: i.quantity, unit: i.unit ?? '' }));
  return {
    title: recipe?.title ?? '',
    cuisines: recipeCuisines(recipe),
    method: recipe?.method ?? null,
    steps: stepRowsFromRecipe(recipe),
    servings: recipe?.servings ?? null,
    prepMinutes: recipe?.prep_minutes ?? null,
    cookMinutes: recipe?.cook_minutes ?? null,
    source: recipe?.source ?? '',
    rows: rows.length ? rows : [emptyRow()],
    positions: Object.fromEntries(ingredients.map((i) => [i.id, i.position])),
    rejected: [],
    editorId: null,
    editorOpen: false,
  };
}

const patchKeyed = <T extends { key: string }>(list: T[], key: string, patch: Partial<T>) =>
  list.map((row) => (row.key === key ? { ...row, ...patch } : row));
/** Without this row; the form never shows an empty list. */
const dropKeyed = <T extends { key: string }>(list: T[], key: string, blank: () => T) => {
  const rest = list.filter((row) => row.key !== key);
  return rest.length ? rest : [blank()];
};

/** The new grocery item that the quick editor makes for an ingredient. */
export interface NewIngredientItem {
  name: string;
  quantity: number | null;
  unit: string | null;
  status: GroceryItem['status'];
}

export function useRecipeForm({
  open,
  recipe,
  ingredients,
  groupId,
  groceryItems,
  allIngredients,
  staples = DEFAULT_STAPLE_KEYS,
  aliases = NO_ALIASES,
  onRemember,
  onPatchIngredient,
  onRemoveIngredientRow,
  onCreateGroceryItemForIngredient,
  onSave,
  onDiscard,
  onClose,
}: {
  open: boolean;
  /** Edit this one; omit to add. */
  recipe?: Recipe;
  ingredients?: RecipeIngredient[];
  groupId: string;
  /** Active grocery items; empty when recipes and groceries are not linked. */
  groceryItems: GroceryItem[];
  /** The ingredients of every recipe, for the name suggestions. */
  allIngredients: RecipeIngredient[];
  /** Household staples and taught names (useRecipeMatch). */
  staples?: ReadonlySet<string>;
  aliases?: ReadonlyMap<string, string>;
  /** Accept and Reject teach the next scan. */
  onRemember?: (alias: string, itemName: string) => void;
  /** Draft review writes these to the store at once. */
  onPatchIngredient?: (id: string, patch: Partial<RecipeIngredient>) => void;
  onRemoveIngredientRow?: (id: string) => void;
  onCreateGroceryItemForIngredient?: (ingredient: RecipeIngredient, input: NewIngredientItem) => void;
  /** `removed` holds the ids of the ingredients that were taken out here (useRecipeWrites' saveRecipe). */
  onSave: (recipe: Recipe, ingredients: RecipeIngredient[], removed: string[]) => void;
  /** Throws a scanned draft away. */
  onDiscard?: (recipe: Recipe) => void;
  onClose: () => void;
}) {
  const { form, start, set, update } = useItemForm(open, () => recipeFormFrom(recipe, ingredients));
  // Timers are kept only where the server stores structured steps.
  const withSteps = useModules().server('recipes.steps');
  const nameSuggestions = useMemo(() => ingredientNameSuggestions(groceryItems, allIngredients), [groceryItems, allIngredients]);
  const annotateName = (name: string) => {
    const status = ingredientStatus(name, groceryItems);
    return status === 'none' ? null : STATUS_NOTE[status];
  };

  // ── Rows ─────────────────────────────────────────────────────────────────
  const setRow = (key: string, patch: Partial<RecipeFormRow>) => update((f) => ({ ...f, rows: patchKeyed(f.rows, key, patch) }));
  const setStep = (key: string, patch: Partial<StepFormRow>) => update((f) => ({ ...f, steps: patchKeyed(f.steps, key, patch) }));
  const moveStep = (key: string, by: -1 | 1) =>
    update((f) => {
      const from = f.steps.findIndex((s) => s.key === key);
      const to = from + by;
      if (from < 0 || to < 0 || to >= f.steps.length) return f;
      const steps = [...f.steps];
      [steps[from], steps[to]] = [steps[to], steps[from]];
      return { ...f, steps };
    });

  // ── Review of a scanned draft ────────────────────────────────────────────
  const reviewing = !!recipe?.draft;
  const liveOf = (id: string | null | undefined) => (id ? (ingredients ?? []).find((i) => i.id === id) : undefined);
  const rows = form.rows.map((row) => {
    const ingredient = reviewing ? liveOf(row.id) : undefined;
    const state = ingredient ? ingredientReviewState(ingredient, groceryItems, allIngredients, staples, aliases) : null;
    // A match someone said no to is a new item.
    const review: IngredientReviewState | null =
      ingredient && state?.kind === 'suggestion' && form.rejected.includes(ingredient.id) ? { kind: 'new' } : state;
    return { ...row, ingredient, review };
  });

  // Accept and the quick editor write to the store at once. The row has to
  // follow, because Save builds every ingredient again from the rows.
  const patchIngredient = (id: string, patch: Partial<RecipeIngredient>) => {
    onPatchIngredient?.(id, patch);
    update((f) => ({
      ...f,
      rows: f.rows.map((row) =>
        row.id !== id
          ? row
          : {
              ...row,
              ...(patch.name !== undefined && { name: patch.name }),
              ...(patch.quantity !== undefined && { quantity: patch.quantity }),
              ...(patch.unit !== undefined && { unit: patch.unit ?? '' }),
              ...(patch.item_name !== undefined && { itemName: patch.item_name }),
            }
      ),
    }));
  };
  const remember = (id: string, itemName?: string) => {
    const live = liveOf(id);
    const key = live ? ingredientMatchKey(live) : null;
    if (key) onRemember?.(key, itemName ?? key);
  };

  const editing = liveOf(form.editorId) ?? null;

  const canSubmit = !!form.title.trim();
  const submit = () => {
    if (!canSubmit) return;
    const method = methodFields(stepsFromRows(form.steps), withSteps);
    const live = recipe && liveRow(recipes$, recipe);
    const rowOf = (f: RecipeForm, of: Recipe): Recipe => ({
      ...of,
      title: f.title.trim(),
      cuisines: f.cuisines,
      method: f.method,
      ...methodFields(stepsFromRows(f.steps), withSteps),
      servings: f.servings,
      prep_minutes: f.prepMinutes,
      cook_minutes: f.cookMinutes,
      source: f.source.trim() || null,
    });
    const saved: Recipe = live
      ? // Saving a scanned draft makes it a recipe like any other.
        { ...mergeEdit(live, rowOf(start, live), rowOf(form, live), [['instructions', 'steps']]), draft: false }
      : buildRecipe({
          groupId,
          title: form.title,
          cuisines: form.cuisines,
          method: form.method,
          instructions: method.instructions,
          servings: form.servings,
          prepMinutes: form.prepMinutes,
          cookMinutes: form.cookMinutes,
          source: form.source,
          sourceType: 'manual',
        });
    if (!recipe && method.steps !== undefined) saved.steps = method.steps;
    const build = (r: RecipeFormRow, position: number) =>
      buildRecipeIngredient({ id: r.id, recipeId: saved.id, groupId, name: r.name, itemName: r.itemName, quantity: r.quantity, unit: r.unit || null, position });
    const kept = form.rows.filter((r) => r.name.trim());
    const lines = kept.flatMap((r, position) => {
      const edited = build(r, position);
      const before = r.id ? start.rows.find((s) => s.id === r.id) : undefined;
      if (!before?.id) return edited;
      const now = liveOf(before.id);
      if (now) return mergeEdit(now, { ...edited, ...build(before, start.positions[before.id]), created_at: edited.created_at, updated_at: edited.updated_at }, edited);
      // Someone took it out while the sheet was open: it stays out, unless it was changed here.
      return JSON.stringify(before) === JSON.stringify(r) ? [] : build({ ...r, id: undefined }, position);
    });
    const keptIds = new Set(kept.map((r) => r.id));
    onSave(saved, lines, start.rows.flatMap((r) => (r.id && !keptIds.has(r.id) ? [r.id] : [])));
    onClose();
  };

  return {
    form,
    set,
    withSteps,
    unitOptions: UNIT_OPTIONS,
    nameSuggestions,
    annotateName,
    toggleMethod: (method: RecipeMethod) => update((f) => ({ ...f, method: f.method === method ? null : method })),
    /** Each ingredient row, with what the review says about it. */
    rows,
    setRow,
    addRow: () => update((f) => ({ ...f, rows: [...f.rows, emptyRow()] })),
    removeRow: (key: string) => update((f) => ({ ...f, rows: dropKeyed(f.rows, key, emptyRow) })),
    setStep,
    addStep: () => update((f) => ({ ...f, steps: [...f.steps, emptyStepRow()] })),
    removeStep: (key: string) => update((f) => ({ ...f, steps: dropKeyed(f.steps, key, emptyStepRow) })),
    moveStep,
    reviewing,
    /** Matches still to look at. They never hold up a save. */
    suggestionCount: rows.filter((r) => r.review?.kind === 'suggestion').length,
    acceptMatch: (id: string, itemName: string) => {
      remember(id, itemName);
      patchIngredient(id, { item_name: itemName });
    },
    rejectMatch: (id: string) => {
      remember(id);
      update((f) => ({ ...f, rejected: [...f.rejected, id] }));
    },
    /** The quick editor for one ingredient of a draft. */
    editor: {
      open: form.editorOpen,
      id: form.editorId,
      ingredient: editing,
      show: (id: string) => set({ editorId: id, editorOpen: true }),
      close: () => set({ editorOpen: false }),
      save: (patch: Partial<RecipeIngredient>) => {
        if (form.editorId) patchIngredient(form.editorId, patch);
      },
      remove: (id: string) => {
        onRemoveIngredientRow?.(id);
        // The row goes too, or Save would bring the ingredient back.
        update((f) => {
          const row = f.rows.find((r) => r.id === id);
          return row ? { ...f, rows: dropKeyed(f.rows, row.key, emptyRow) } : f;
        });
      },
      createItem: onCreateGroceryItemForIngredient
        ? (input: NewIngredientItem) => {
            if (!editing) return;
            onCreateGroceryItemForIngredient(editing, input);
            update((f) => ({ ...f, rows: f.rows.map((r) => (r.id === editing.id ? { ...r, itemName: input.name.trim() } : r)) }));
          }
        : undefined,
    },
    canSubmit,
    submit,
    discard:
      recipe?.draft && onDiscard
        ? () => {
            onDiscard(recipe);
            onClose();
          }
        : undefined,
  };
}
