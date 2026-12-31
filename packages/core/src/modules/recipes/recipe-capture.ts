// "Scan a recipe": photo, AI parse, draft recipe. Each app only takes the
// photo (a file input and a smaller copy on web, the camera or library on the
// phone); this reads it, builds the draft and keeps the photo with it.
//
// Any failure before the draft is built throws and makes nothing. The rows
// are returned, not written: the caller (use-recipes-page.ts) saves them and
// opens the match step or the review sheet.

import type { SupabaseClient } from '@supabase/supabase-js';
import { AI_TIMEOUT_MS, type ApiClient } from '../../api-client';
import type { GroceryItem, RecipeIngredient } from '../../types';
import {
  deleteDocument,
  linkDocument,
  listDocumentsForEntity,
  uploadDocument,
  validateDocumentMeta,
  type DocumentUploadInput,
} from '../documents/documents';
import { cleanNutrition, withBasis } from './nutrition';
import type { CaptureRecipeResult, ParsedRecipeIngredient } from './recipe-parts';
import { buildRecipe, buildRecipeIngredient, instructionsFromSteps, itemMatchLibrary } from './recipes';
import { scannedItemName, stapleKeys } from './scan-match';
import { methodFields, stepsFromParsed } from './steps';

/** What POST /api/parse-recipe answers. */
export interface ParsedRecipe {
  title?: string;
  ingredients?: ParsedRecipeIngredient[];
  /** The steps as plain text. */
  steps?: string[];
  /** Recipes v2: steps with timers and ingredient positions; read with stepsFromParsed. */
  structuredSteps?: unknown;
  servings?: number;
  prep_minutes?: number;
  cook_minutes?: number;
  source?: string;
  /** One serving's numbers, printed on the page or estimated. */
  nutrition?: unknown;
}

/** The photo as the app read it: once for the parser, once for the upload. */
export interface RecipePhoto {
  dataUrl: string;
  /** The name the draft shows as its source when the page names none. */
  filename: string;
  upload: DocumentUploadInput;
}

export interface RecipeScanContext {
  api: ApiClient;
  supabase: SupabaseClient;
  groupId: string;
  createdBy: string | null;
  /** Shopping list items and other recipes' ingredients, for one name per grocery item. */
  groceryItems: GroceryItem[];
  existingIngredients: RecipeIngredient[];
  /** Household staples and taught names (useRecipeMatch); defaults when omitted. */
  staples?: ReadonlySet<string>;
  aliases?: ReadonlyMap<string, string>;
  /** The server has the `recipes.steps` column, so keep the parsed timers and links. */
  withSteps?: boolean;
  /** The server has the `recipes.nutrition` column, so keep the numbers for one serving. */
  withNutrition?: boolean;
}

/** The draft a parsed page becomes. */
export function draftFromParsed(
  parsed: ParsedRecipe,
  filename: string,
  { groupId, createdBy, groceryItems, existingIngredients, staples, aliases, withSteps, withNutrition }: Omit<RecipeScanContext, 'api' | 'supabase'>,
): CaptureRecipeResult {
  // A row links by itself only on a safe match (the same name, one or many)
  // or a name the household taught. Any other keeps the parser's guess, which
  // the match step asks about.
  const ctx = {
    library: itemMatchLibrary(groceryItems, existingIngredients),
    staples: staples ?? stapleKeys([]),
    aliases: aliases ?? new Map<string, string>(),
  };
  const recipe = buildRecipe({
    groupId,
    title: parsed.title || 'Scanned recipe',
    instructions: instructionsFromSteps(parsed.steps ?? []),
    servings: parsed.servings ?? null,
    prepMinutes: parsed.prep_minutes ?? null,
    cookMinutes: parsed.cook_minutes ?? null,
    source: parsed.source || filename,
    sourceType: 'photo',
    draft: true,
    createdBy,
  });

  // Each row's id by its place in the parsed list, so the structured steps'
  // ingredient positions turn into ids.
  const idAt = new Map<number, string>();
  const ingredients: RecipeIngredient[] = [];
  (parsed.ingredients ?? []).forEach((line, at) => {
    if (!line.name.trim()) return;
    const row = buildRecipeIngredient({
      recipeId: recipe.id,
      groupId,
      name: line.name,
      itemName: scannedItemName(line.item || line.name, ctx, line.name),
      quantity: line.quantity ?? null,
      unit: line.unit ?? null,
      position: ingredients.length,
    });
    idAt.set(at, row.id);
    ingredients.push(row);
  });

  const steps = withSteps ? stepsFromParsed(parsed.structuredSteps, (at) => idAt.get(at)) : null;
  if (steps) Object.assign(recipe, methodFields(steps, true));
  const nutrition = withNutrition ? cleanNutrition(parsed.nutrition) : null;
  if (nutrition) recipe.nutrition = withBasis(nutrition, recipe.servings, ingredients);
  return { recipe, ingredients };
}

/** Reads a recipe photo and returns its draft, with the photo kept as the recipe's document. Throws a message to show. */
export async function captureRecipe(photo: RecipePhoto, context: RecipeScanContext): Promise<CaptureRecipeResult> {
  const { api, supabase, groupId, groceryItems, existingIngredients } = context;
  const refused = validateDocumentMeta({ mimeType: photo.upload.mimeType, sizeBytes: photo.upload.sizeBytes });
  if (refused) throw new Error(refused);

  const parsed = await api.json<ParsedRecipe>(
    '/api/parse-recipe',
    {
      method: 'POST',
      body: JSON.stringify({ images: [photo.dataUrl], libraryNames: itemMatchLibrary(groceryItems, existingIngredients) }),
    },
    { timeoutMs: AI_TIMEOUT_MS },
  );
  if (!parsed.title && !parsed.ingredients?.length && !parsed.steps?.length) {
    throw new Error("Couldn't find a recipe in that photo. Try a clearer shot, or enter it manually.");
  }

  const draft = draftFromParsed(parsed, photo.filename, context);
  const doc = await uploadDocument({
    supabase,
    groupId,
    input: photo.upload,
    docType: 'photo',
    source: 'other',
    title: draft.recipe.title,
  });
  await linkDocument({ supabase, documentId: doc.id, groupId, entityType: 'recipe', entityId: draft.recipe.id });
  return draft;
}

/** Deletes a dropped draft's photo. The caller deletes the rows. */
export async function discardRecipeDraftPhoto(supabase: SupabaseClient, recipeId: string): Promise<void> {
  for (const doc of await listDocumentsForEntity(supabase, 'recipe', recipeId)) await deleteDocument(supabase, doc);
}
