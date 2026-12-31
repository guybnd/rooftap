'use client';

// One recipe's page on web and phone: what you have and still need, the steps
// and the running cook, the row editor, "Add missing" and the edit form. Each
// app keeps its layout and its way out of the page.

import { useMemo, useRef, useState } from 'react';
import type { ApiClient } from '../../api-client';
import type { GroceryItem, Recipe, RecipeIngredient } from '../../types';
import { appToast } from '../../app-toast';
import { pageReady } from '../../data/page-ready';
import { readableRows } from '../../data/use-rows';
import { useStoreAnswered } from '../../data/use-store-loaded';
import { feel } from '../../feel';
import { undoToast } from '../../undo-toast';
import { groceryMatchIndex, matchFromIndex } from '../groceries/grocery-match';
import { recipeHaveStatus } from './have-status';
import { recipeKindLine } from './recipe-parts';
import { cuisinesOf, ingredientMatchKey, recipeLineWrite, recipeShoppingLines, type RecipeShoppingLine } from './recipes';
import { methodFields } from './steps';
import { useCooks } from './use-cooks';
import { useRecipeBook, useRecipeRow, useRecipeStepList } from './use-recipe-book';
import { useRecipeNutrition } from './use-recipe-nutrition';
import type { NewIngredientItem } from './use-recipe-form';
import { useStepEditor } from './use-step-editor';

export interface RecipePageInput {
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  recipeId: string;
  api: ApiClient;
  /** Leaves the page once the recipe is deleted. */
  onDeleted: () => void;
  /** Asks to show timer alerts, before the first timer starts. */
  askTimerAlerts: () => void;
}

export function useRecipePage({ groupId, currentUserId, recipeId, api, onDeleted, askTimerAlerts }: RecipePageInput) {
  const book = useRecipeBook(groupId, currentUserId);
  const { groceriesLinked, groceryItems, staples, patchRecipe, patchIngredient } = book;
  const recipe = useRecipeRow(book.recipes$, recipeId);
  const answered = useStoreAnswered(book.recipes$);
  const ingredients = useMemo(
    () => book.allIngredients.filter((i) => i.recipe_id === recipeId).sort((a, b) => a.position - b.position),
    [book.allIngredients, recipeId],
  );

  // ── Have and need ────────────────────────────────────────────────────────
  // Worked out once per change to the ingredients, the list or the staples,
  // from one index of the list.
  const title = recipe?.title;
  const have = useMemo(() => {
    const index = groceryMatchIndex(groceryItems);
    const matches = new Map<string, GroceryItem | null>();
    for (const line of ingredients) matches.set(line.id, matchFromIndex(ingredientMatchKey(line), index));
    const lines = groceriesLinked && title != null ? recipeShoppingLines(ingredients, groceryItems, title, staples) : [];
    return { matches, lines, status: recipeHaveStatus(ingredients, index, staples) };
  }, [ingredients, groceryItems, staples, groceriesLinked, title]);

  // ── Steps and the running cook ───────────────────────────────────────────
  // Ingredients and steps are two tabs (a wide web page shows both).
  const [pane, setPane] = useState<'ingredients' | 'steps'>('ingredients');
  const steps = useRecipeStepList(recipe);
  const cooks = useCooks(groupId, currentUserId);
  const cook = cooks.cookForRecipe(recipeId);
  // The one-second clock lives in the cook card and the step chips, so only
  // they redraw each second.
  const clockOn = !!cook && cook.session.timers.length > 0;
  // Steps are edited right on the Steps tab; each change saves at once.
  const stepEditor = useStepEditor(
    steps,
    (next) => {
      if (!recipe) return;
      patchRecipe(recipe.id, methodFields(next, book.stepsOn));
      // The first steps of a recipe: stay on them once the tabs appear.
      if (steps.length === 0 && next.length > 0) setPane('steps');
    },
    { undo: (message, onUndo) => undoToast(message, onUndo) },
  );
  const onCookTimer = (run: (cookId: string, timerId: string) => void) => (timerId: string | null | undefined) => {
    if (cook && timerId) run(cook.session.id, timerId);
  };

  const nutrition = useRecipeNutrition({ on: book.nutritionOn, api, recipe, ingredients, save: (patch) => recipe && patchRecipe(recipe.id, patch) });

  // ── Sheets ───────────────────────────────────────────────────────────────
  const [editing, setEditing] = useState(false);
  // Only the edit form shows these, so they are read from the book when it
  // opens, not on every change to any recipe.
  const cuisineSuggestions = useMemo(
    () => (editing ? cuisinesOf(readableRows<Recipe>(book.recipes$.peek())) : []),
    [editing, book.recipes$],
  );

  // The row editor. Its ingredient stays set while the sheet closes.
  const [lineId, setLineId] = useState<string | null>(null);
  const [lineOpen, setLineOpen] = useState(false);
  const line = lineId ? (ingredients.find((i) => i.id === lineId) ?? null) : null;
  const [missingOpen, setMissingOpen] = useState(false);
  // A row opened from "Add missing" comes back to it when its editor closes.
  const backToMissing = useRef(false);
  const editLine = (ingredient: RecipeIngredient) => {
    setLineId(ingredient.id);
    setLineOpen(true);
  };
  const closeLine = () => {
    setLineOpen(false);
    if (!backToMissing.current) return;
    backToMissing.current = false;
    setMissingOpen(true);
  };

  // One write per grocery item: lines that buy the same item fold into one
  // row with both amounts in its note (recipeShoppingLines).
  const addLines = (lines: RecipeShoppingLine[]) => {
    if (!book.groupId || !recipe || !groceriesLinked || lines.length === 0) return;
    feel('commit');
    for (const shopping of lines) {
      const write = recipeLineWrite(shopping, { groupId: book.groupId, recipeId: recipe.id, createdBy: currentUserId ?? null });
      if (write.kind === 'patch') book.patchGrocery(write.id, write.patch);
      else book.writeGrocery(write.item);
    }
    appToast.success(lines.length === 1 ? `Added ${lines[0].name} to Groceries` : `Added ${lines.length} to Groceries`);
  };

  return {
    ...book,
    /** The recipe is here, or the server said it is not. Until then the page waits. */
    ready: pageReady(answered, recipe),
    recipe,
    ingredients,
    facts: recipe && {
      kind: recipeKindLine(recipe),
      hasStats: recipe.servings != null || recipe.prep_minutes != null || recipe.cook_minutes != null,
      have: have.status.have,
      total: have.status.total,
      ready: groceriesLinked && have.status.canMake,
      missing: have.lines.filter((l) => !l.onList).length,
    },
    /** The shopping list item an ingredient is linked to. */
    itemFor: (ingredient: RecipeIngredient) => have.matches.get(ingredient.id) ?? null,
    /** "Add to list" on one row: straight onto the list, no editor in the way. */
    addToList: (ingredient: RecipeIngredient) => {
      if (recipe) addLines(recipeShoppingLines([ingredient], groceryItems, recipe.title).filter((l) => !l.onList));
    },
    setToTry: (on: boolean) => {
      if (!recipe) return;
      feel('commit');
      patchRecipe(recipe.id, { to_try: on });
    },
    deleteRecipe: async () => {
      if (recipe && (await book.confirmRemoveRecipe(recipe))) onDeleted();
    },
    pane,
    setPane,
    steps,
    stepEditor,
    cooks,
    cook,
    clockOn,
    /** The page offers "Start cooking" (and that button is the main one). */
    canStart: cooks.enabled && steps.length > 0 && !cook,
    startCooking: () => {
      feel('commit');
      cooks.start(recipeId);
      setPane('steps');
    },
    /** Props for a step's timer chip. */
    stepTimer: (timer: { label: string; seconds: number }, stepIndex: number, timerIndex: number) => ({
      label: timer.label,
      seconds: timer.seconds,
      session: cook?.session ?? null,
      step: steps[stepIndex],
      stepIndex,
      timerIndex,
      clockOn,
      onStart: () => {
        askTimerAlerts();
        cooks.start(recipeId, { step: stepIndex, index: timerIndex });
      },
      onPause: onCookTimer(cooks.pause),
      onResume: onCookTimer(cooks.resume),
      onDismiss: onCookTimer(cooks.stopTimer),
    }),
    nutrition,
    editing,
    setEditing,
    cuisineSuggestions,
    openMissing: () => {
      feel('select');
      setMissingOpen(true);
    },
    missingSheet: {
      open: missingOpen,
      onOpenChange: setMissingOpen,
      recipeTitle: recipe?.title ?? '',
      lines: have.lines,
      canRemember: book.match.canRemember,
      onSetStaple: (name: string) => book.match.setStaple(name, true),
      onEdit: (ingredient: RecipeIngredient) => {
        backToMissing.current = true;
        setMissingOpen(false);
        editLine(ingredient);
      },
      onAdd: addLines,
    },
    editLine,
    lineSheet: {
      open: lineOpen,
      close: closeLine,
      /** Gives each opening its own editor. */
      key: lineOpen ? `line-${lineId}` : 'closed',
      form: {
        ingredient: line,
        recipeTitle: recipe?.title ?? '',
        groceryItems,
        allIngredients: book.allIngredients,
        onSaveIngredient: (patch: Partial<RecipeIngredient>) => {
          if (lineId) patchIngredient(lineId, patch);
        },
        onRemoveIngredient: book.removeIngredient,
        onToggleGroceryStatus: groceriesLinked ? (item: GroceryItem) => book.toggleItem(item) : undefined,
        onCreateGroceryItem: groceriesLinked
          ? (input: NewIngredientItem) => {
              if (recipe && line) book.addItemFor(recipe, line, input);
            }
          : undefined,
        onEditFullRecipe: () => {
          backToMissing.current = false;
          setLineOpen(false);
          setEditing(true);
        },
      },
    },
  };
}
