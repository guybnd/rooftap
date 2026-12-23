'use client';

// Cook mode on web and phone: the recipe's steps, the step you are on (the
// running cook's, or this page's own while running cooks are off) and Stop.
// Each app keeps its keys, swipes, voice and how the screen stays awake.

import { useCallback, useEffect, useRef, useState } from 'react';
import { recipeIngredients$, recipes$ } from '../../data/stores';
import { useReconnectSync } from '../../data/create-group-store';
import { pageReady } from '../../data/page-ready';
import { useRows } from '../../data/use-rows';
import { useStoreAnswered } from '../../data/use-store-loaded';
import { feel } from '../../feel';
import { meterSegments } from '../../feed';
import { undoToast } from '../../undo-toast';
import { stepIngredients } from './steps';
import { useCooks } from './use-cooks';
import { useRecipeRow, useRecipeStepList } from './use-recipe-book';

export function useCookPage(groupId: string | null | undefined, currentUserId: string | null | undefined, recipeId: string) {
  const recs$ = recipes$(groupId);
  const ings$ = recipeIngredients$(groupId);
  useReconnectSync(recs$);
  useReconnectSync(ings$);
  const recipe = useRecipeRow(recs$, recipeId);
  const answered = useStoreAnswered(recs$);
  const ingredients = useRows(ings$, (i) => i.recipe_id === recipeId);
  const steps = useRecipeStepList(recipe);

  const cooks = useCooks(groupId, currentUserId);
  const cook = cooks.cookForRecipe(recipeId);
  const [ownStep, setOwnStep] = useState(0);
  const lastStep = Math.max(0, steps.length - 1);
  const step = cook ? cook.step : Math.min(ownStep, lastStep);

  // Opening cook mode starts the cook (or picks up the one running).
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !cooks.enabled || !recipe || cook) return;
    started.current = true;
    cooks.start(recipeId);
  }, [cooks, recipe, cook, recipeId]);

  const { setStep } = cooks;
  const cookId = cook?.session.id;
  const go = useCallback(
    (delta: number) => {
      const next = Math.min(Math.max(0, step + delta), lastStep);
      if (next === step) return;
      feel('select');
      if (cookId) setStep(cookId, next);
      else setOwnStep(next);
    },
    [cookId, setStep, step, lastStep],
  );

  const current = steps[step];
  return {
    /** The recipe is here, or the server said it is not. Until then the page waits. */
    ready: pageReady(answered, recipe),
    recipe,
    steps,
    step,
    current,
    /** The ingredients this step uses. */
    used: current ? stepIngredients(current, ingredients) : [],
    meter: meterSegments(step + 1, Math.max(1, steps.length)),
    last: step >= steps.length - 1,
    cooks,
    cook,
    go,
    /** Stop before the last step: the cook ends, with Undo. */
    stop: () => {
      if (!cookId || !recipe) return;
      feel('remove');
      cooks.finish(cookId);
      undoToast(`Stopped cooking ${recipe.title}`, () => cooks.restore(cookId));
    },
  };
}
