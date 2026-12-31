'use client';

// The Recipes list on web and phone: the book, its search and filters, the
// scan (photo, match step, review sheet) and what the recipe sheet opens on.
// Each app keeps its layout, its row and how it takes a photo.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { GroceryItem, Recipe, RecipeIngredient } from '../../types';
import type { ApiClient } from '../../api-client';
import { appToast } from '../../app-toast';
import { getStoreEnvironment } from '../../data/store-environment';
import { useRows } from '../../data/use-rows';
import { errorText } from '../../error-text';
import { useFuzzySearch } from '../../hooks/use-fuzzy-search';
import { recipeHaveStatusById } from './have-status';
import { captureRecipe, discardRecipeDraftPhoto, type RecipePhoto } from './recipe-capture';
import { upperFirst } from './recipe-parts';
import { RECIPE_METHODS, cuisinesOf, ingredientMatchKey, methodMeta, recipeCuisines, splitRecipeList } from './recipes';
import { useRecipeBook } from './use-recipe-book';
import type { NewIngredientItem } from './use-recipe-form';

const NO_INGREDIENTS: RecipeIngredient[] = [];

function toggled<T>(set: ReadonlySet<T>, value: T): Set<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}

/** A filter above the list. Words only: the emoji is a recipe's own glyph, on its row. */
export interface RecipeChip {
  id: string;
  label: string;
  count?: number;
  on: boolean;
  toggle: () => void;
}

export interface RecipesPageInput {
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  isOnline: boolean;
  api: ApiClient;
  /** Opens a recipe's page. */
  openRecipe: (recipeId: string) => void;
  /** How long a sheet takes to slide away; what it showed is kept until then. 0 where sheets close at once. */
  exitMs?: number;
}

export function useRecipesPage({ groupId, currentUserId, isOnline, api, openRecipe, exitMs = 0 }: RecipesPageInput) {
  const book = useRecipeBook(groupId, currentUserId);
  const { groceriesLinked, toTryOn, allIngredients, groceryItems, match, staples, saveRecipe, removeRecipe } = book;

  const allRecipes = useRows<Recipe>(book.recipes$);
  // The book (To try ideas included, tagged on their rows) and scanned drafts.
  const { recipes, drafts, toTry } = useMemo(() => splitRecipeList(allRecipes), [allRecipes]);

  const ingredientsByRecipe = useMemo(() => {
    const map = new Map<string, RecipeIngredient[]>();
    for (const line of allIngredients) {
      const lines = map.get(line.recipe_id);
      if (lines) lines.push(line);
      else map.set(line.recipe_id, [line]);
    }
    return map;
  }, [allIngredients]);
  const ingredientsOf = (recipeId: string) => ingredientsByRecipe.get(recipeId) ?? NO_INGREDIENTS;

  // Each recipe's have/need numbers, worked out once per change for the rows,
  // the "Can make now" filter and the count under the title.
  const haveById = useMemo(
    () => recipeHaveStatusById([...recipes, ...toTry].map((r) => r.id), ingredientsByRecipe, groceryItems, staples),
    [recipes, toTry, ingredientsByRecipe, groceryItems, staples],
  );
  const canMakeCount = useMemo(
    () => (groceriesLinked ? recipes.filter((r) => haveById.get(r.id)?.canMake).length : 0),
    [groceriesLinked, recipes, haveById],
  );

  // ── Search and filters ───────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  // The To try chip narrows the list to the ideas; search and the other chips apply to either.
  const [toTryPicked, setToTryPicked] = useState(false);
  const [canMakePicked, setCanMakePicked] = useState(false);
  const [cuisines, setCuisines] = useState<ReadonlySet<string>>(new Set());
  const [methods, setMethods] = useState<ReadonlySet<string>>(new Set());
  const toTryOnly = toTryOn && toTryPicked;
  const canMakeOnly = groceriesLinked && canMakePicked;
  const shown = toTryOnly ? toTry : recipes;
  const cuisineOptions = useMemo(() => cuisinesOf(shown), [shown]);

  const found = useFuzzySearch(shown, search, ['title']);
  const filtered = useMemo(
    () =>
      found.filter((r) => {
        if (cuisines.size && !recipeCuisines(r).some((c) => cuisines.has(c))) return false;
        // Unset method filters as "other".
        if (methods.size && !methods.has(r.method ?? 'other')) return false;
        return !canMakeOnly || !!haveById.get(r.id)?.canMake;
      }),
    [found, cuisines, methods, canMakeOnly, haveById],
  );

  const chips: RecipeChip[] = [];
  if (recipes.length > 0 || toTry.length > 0) {
    if (toTryOn) {
      chips.push({ id: 'to-try', label: 'To try', count: toTry.length, on: toTryOnly, toggle: () => setToTryPicked((v) => !v) });
    }
    if (groceriesLinked) {
      chips.push({ id: 'can-make', label: 'Can make now', on: canMakeOnly, toggle: () => setCanMakePicked((v) => !v) });
    }
    for (const m of RECIPE_METHODS) {
      chips.push({ id: `method:${m}`, label: methodMeta(m).label, on: methods.has(m), toggle: () => setMethods((s) => toggled(s, m)) });
    }
    for (const c of cuisineOptions) {
      chips.push({ id: `cuisine:${c}`, label: upperFirst(c), on: cuisines.has(c), toggle: () => setCuisines((s) => toggled(s, c)) });
    }
  }

  // ── The recipe sheet and the match step ──────────────────────────────────
  // What the sheet shows ({} is "New recipe", {recipe} an edit or a draft's
  // review) stays set while the sheet slides away, so it does not go blank.
  const [sheet, setSheet] = useState<{ recipe?: Recipe } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [matchFor, setMatchFor] = useState<Recipe | null>(null);
  const [matchOpen, setMatchOpen] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);
  const afterExit = (run: () => void) => {
    clearTimeout(leaving.current);
    if (exitMs > 0) leaving.current = setTimeout(run, exitMs);
    else run();
  };

  const openSheet = (next: { recipe?: Recipe }) => {
    clearTimeout(leaving.current);
    setSheet(next);
    setSheetOpen(true);
  };
  const openNew = () => openSheet({});
  const openReview = (recipe: Recipe) => openSheet({ recipe });
  const closeSheet = () => {
    setSheetOpen(false);
    afterExit(() => setSheet(null));
  };
  // The review sheet rises once the match sheet has slid away.
  const finishMatch = () => {
    const recipe = matchFor;
    setMatchOpen(false);
    afterExit(() => {
      setMatchFor(null);
      if (recipe) openReview(recipe);
    });
  };

  // A new recipe opens its page, so it never lands out of sight.
  const saveNew = (recipe: Recipe, lines: RecipeIngredient[]) => {
    saveRecipe(recipe, lines);
    openRecipe(recipe.id);
  };
  const saveEdit = (edited: Recipe, lines: RecipeIngredient[], removed: string[]) => {
    const wasDraft = allRecipes.find((r) => r.id === edited.id)?.draft === true;
    saveRecipe(edited, lines, removed);
    // A scanned draft leaves the drafts strip on Save: say where it went.
    if (wasDraft && !edited.draft) {
      appToast.success(`Saved ${edited.title.trim() || 'recipe'} to Recipes`, {
        duration: 5000,
        action: { label: 'Open', run: () => openRecipe(edited.id) },
      });
    }
  };
  // Closing the sheet without Discard or Save keeps the draft (the strip opens it again).
  const discard = async (recipe: Recipe) => {
    removeRecipe(recipe.id);
    try {
      await discardRecipeDraftPhoto(getStoreEnvironment().supabase, recipe.id);
    } catch {
      // The recipe is already gone from the list; a photo left behind shows in Documents.
    }
  };

  // ── Scan ─────────────────────────────────────────────────────────────────
  const [scanning, setScanning] = useState(false);
  /** `take` reads the photo; null when the person backed out, a throw when it can't be read. */
  const scan = async (take: () => Promise<RecipePhoto | null>) => {
    if (!book.groupId || !isOnline || scanning) return;
    setScanning(true);
    try {
      const photo = await take();
      if (!photo) return;
      const { recipe, ingredients } = await captureRecipe(photo, {
        api,
        supabase: getStoreEnvironment().supabase,
        groupId: book.groupId,
        createdBy: currentUserId ?? null,
        groceryItems,
        existingIngredients: allIngredients,
        staples: match.staples,
        aliases: match.aliases,
        withSteps: book.stepsOn,
        withNutrition: book.nutritionOn,
      });
      saveRecipe(recipe, ingredients);
      // The match step first, while Groceries is on: it shows what the scan
      // matched and asks about the doubtful ones.
      if (groceriesLinked && ingredients.length > 0) {
        clearTimeout(leaving.current);
        setMatchFor(recipe);
        setMatchOpen(true);
      } else openReview(recipe);
    } catch (err) {
      appToast.error(errorText(err, 'Could not scan that photo.'));
      openNew();
    } finally {
      setScanning(false);
    }
  };

  const reviewing = sheet?.recipe;
  const draftReview = reviewing?.draft ? reviewing : undefined;

  return {
    ...book,
    recipes,
    drafts,
    toTry,
    shown,
    filtered,
    canMakeCount,
    haveById,
    ingredientsOf,
    search,
    setSearch,
    toTryOnly,
    /** The search or a chip other than To try narrows the list. */
    narrowed: !!search.trim() || cuisines.size > 0 || methods.size > 0 || canMakeOnly,
    /** The filter chips in order; none before the first recipe. */
    chips,
    toggleToTryTag: (recipe: Recipe) => book.patchRecipe(recipe.id, { to_try: !recipe.to_try }),
    openNew,
    openReview,
    scanning,
    scan,
    sheet: {
      open: sheetOpen,
      close: closeSheet,
      /** Gives each opening its own form. */
      key: sheet ? (reviewing?.id ?? 'new') : 'closed',
      form: {
        recipe: reviewing,
        ingredients: reviewing ? ingredientsOf(reviewing.id) : undefined,
        groceryItems,
        allIngredients,
        cuisineSuggestions: cuisineOptions,
        onSave: reviewing ? saveEdit : saveNew,
        // Only a scanned draft's review: its rows save straight to the store,
        // like the row editor on a recipe's page.
        onDiscard: draftReview && discard,
        onPatchIngredient: draftReview && book.patchIngredient,
        onRemoveIngredientRow: draftReview && book.removeIngredient,
        onToggleGroceryItemStatus: draftReview && groceriesLinked ? (item: GroceryItem) => book.toggleItem(item) : undefined,
        onCreateGroceryItemForIngredient:
          draftReview && groceriesLinked
            ? (line: RecipeIngredient, input: NewIngredientItem) => book.addItemFor(draftReview, line, input)
            : undefined,
        staples: match.staples,
        aliases: match.aliases,
        onRemember: draftReview && groceriesLinked ? match.remember : undefined,
      },
    },
    /** The match step's props while a scan is on it. */
    matchSheet: matchFor && {
      open: matchOpen,
      onDone: finishMatch,
      ingredients: ingredientsOf(matchFor.id),
      groceryItems,
      allIngredients,
      context: match.context,
      canRemember: match.canRemember,
      staplesShown: match.staplesShown,
      onSame: (line: RecipeIngredient, itemName: string) => {
        match.remember(ingredientMatchKey(line), itemName);
        book.patchIngredient(line.id, { item_name: itemName });
      },
      onNew: (line: RecipeIngredient) => match.remember(ingredientMatchKey(line), ingredientMatchKey(line)),
      onSetStaple: match.setStaple,
      onAddToList: (line: RecipeIngredient, name: string) =>
        book.addItemFor(matchFor, line, { name, quantity: line.quantity, unit: line.unit }),
    },
  };
}
