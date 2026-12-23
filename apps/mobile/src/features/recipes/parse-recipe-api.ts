// HOUP-153: native calls to POST /api/parse-recipe (the AI recipe-parse
// backend at apps/web/src/app/api/parse-recipe/route.ts, now gated by
// getSessionUser() so a Bearer-only request authenticates). Signed through
// the phone's API client (lib/api-client.ts).
import { AI_TIMEOUT_MS, api } from '@/lib/api-client';
import type { ParsedRecipeIngredient } from '@homeup/core';


export interface ParsedRecipe {
  title?: string;
  ingredients?: ParsedRecipeIngredient[];
  steps?: string[];
  /** Recipes v2: steps with timers and ingredient positions; read with core's stepsFromParsed. */
  structuredSteps?: unknown;
  servings?: number;
  prep_minutes?: number;
  cook_minutes?: number;
  source?: string;
}

export async function parseRecipeFromImages(dataUrls: string[], libraryNames: string[]): Promise<ParsedRecipe> {
  const res = await api.fetch(
    '/api/parse-recipe',
    { method: 'POST', body: JSON.stringify({ images: dataUrls, libraryNames }) },
    { timeoutMs: AI_TIMEOUT_MS },
  );

  if (!res.ok) {
    const raw = await res.text();
    let message = 'Failed to parse recipe';
    try {
      message = JSON.parse(raw).error || message;
    } catch {
      message = raw || message;
    }
    throw new Error(message);
  }

  return res.json();
}
