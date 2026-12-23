'use client';

// Recipes' "This week" tab on web and phone: which week shows, the Assistant's
// draft of it (kept, dropped or drafted again) and the sheet for one night.
// The week itself is use-meal-week.ts. Each app keeps its layout.

import { useMemo, useState } from 'react';
import { AI_TIMEOUT_MS, type ApiClient } from '../../api-client';
import { appToast } from '../../app-toast';
import { addDaysISO } from '../../date-utils';
import { usePickedPeriod, useToday } from '../../hooks/use-today';
import { errorText } from '../../error-text';
import { feel } from '../../feel';
import type { MemberProfiles } from '../../household-people';
import { useModules } from '../../modules-store';
import type { Recipe } from '../../types';
import { useCooks } from '../recipes/use-cooks';
import {
  cookName,
  formatMealMinutes,
  mealWeekStart,
  recipeMinutes,
  requestMealDraft,
  type MealDraftNight,
  type MealRole,
} from './meal-plan';
import { useMealWeek, type MealPick } from './use-meal-week';

/** A dish as the night's sheet lists it. */
export interface NightDish {
  id: string;
  recipeId: string;
  title: string;
  role: MealRole;
  time: string | null;
}

export interface MealNightSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  recipes: Recipe[];
  current: { recipeId: string | null; label: string | null; cookUserId: string | null };
  hint: string | null;
  /** Who can cook; empty hides the row (a draft night, or a night with nothing on it yet). */
  members: { id: string; name: string }[];
  onPick: (pick: MealPick) => void;
  onCook: (userId: string | null) => void;
  onClear?: () => void;
  /** The night's dishes; with onAddDish set, the recipe list adds to them. */
  dishes?: NightDish[];
  onAddDish?: (recipeId: string) => void;
  onRemoveDish?: (entryId: string) => void;
  onDishRole?: (entryId: string, role: MealRole) => void;
  /** Starts a cook for each of the night's dishes; absent while running cooks are off. */
  onStartCooking?: () => void;
}

export interface MealWeekPageInput {
  groupId: string;
  currentUserId: string | null;
  memberProfiles: MemberProfiles;
  memberIds: readonly string[];
  api: ApiClient;
}

const dinners = (n: number) => `${n} ${n === 1 ? 'dinner' : 'dinners'}`;

export function useMealWeekPage({ groupId, currentUserId, memberProfiles, memberIds, api }: MealWeekPageInput) {
  const modules = useModules();
  const groceriesLinked = modules.feature('meals.groceries');
  const multiDish = modules.server('meals.multi-dish');
  const today = useToday();
  const [weekStart, setWeekStart] = usePickedPeriod(mealWeekStart(today));
  const week = useMealWeek({
    groupId,
    currentUserId,
    weekStart,
    today,
    groceriesLinked,
    calendarLinked: modules.feature('meals.calendar'),
    multiDish,
  });
  const cooks = useCooks(groupId, currentUserId);

  // null is the week itself; an array is a draft waiting to be kept or dropped.
  const [draft, setDraft] = useState<MealDraftNight[] | null>(null);
  const [drafting, setDrafting] = useState(false);
  // The night whose sheet is open; `draft` marks one picked inside the draft.
  const [picking, setPicking] = useState<{ date: string; draft: boolean } | null>(null);

  const changeWeek = (days: number) => {
    feel('select');
    setDraft(null);
    setWeekStart(addDaysISO(weekStart, days));
  };
  const runDraft = async () => {
    setDrafting(true);
    try {
      const nights = await requestMealDraft((path, init) => api.fetch(path, init, { timeoutMs: AI_TIMEOUT_MS }), weekStart);
      if (nights.length === 0) appToast.message('Every night this week is already planned.');
      else setDraft(nights);
    } catch (err) {
      appToast.error(errorText(err, 'Could not draft the week.'));
    } finally {
      setDrafting(false);
    }
  };
  const keepDraft = () => {
    if (!draft) return;
    const { kept, added } = week.keepDraft(draft);
    setDraft(null);
    feel('success');
    appToast.success(added > 0 ? `Kept ${dinners(kept)}, added ${added} to Groceries` : `Kept ${dinners(kept)}`);
  };
  const addMissing = () => {
    const added = week.addMissing();
    if (added === 0) return;
    feel('commit');
    appToast.success(`Added ${added} to Groceries`);
  };

  // ── The night's sheet ────────────────────────────────────────────────────
  const inDraft = !!picking?.draft;
  const night = picking ? (week.nights.find((n) => n.date === picking.date) ?? null) : null;
  const draftNight = inDraft ? (draft?.find((n) => n.date === picking?.date) ?? null) : null;
  const planned = !inDraft && !!night?.entry;
  const cooking = !inDraft && cooks.enabled ? (night?.dishes ?? []) : [];

  const onPick = (pick: MealPick) => {
    if (!picking) return;
    if (!picking.draft) return week.setNight(picking.date, pick);
    const picked = {
      recipe_id: 'recipeId' in pick ? pick.recipeId : null,
      label: 'label' in pick ? pick.label : null,
      reason: null,
    };
    setDraft((d) => d?.map((n) => (n.date === picking.date ? { ...n, ...picked } : n)) ?? null);
  };

  const nightSheet: MealNightSheetProps = {
    open: !!picking,
    onOpenChange: (open) => {
      if (!open) setPicking(null);
    },
    date: picking?.date ?? today,
    recipes: week.recipes,
    current: inDraft
      ? { recipeId: draftNight?.recipe_id ?? null, label: draftNight?.label ?? null, cookUserId: null }
      : { recipeId: night?.entry?.recipe_id ?? null, label: night?.entry?.label ?? null, cookUserId: night?.cookUserId ?? null },
    hint: night?.hint ?? null,
    members: planned ? memberIds.map((id) => ({ id, name: cookName(id, memberProfiles) ?? 'Member' })) : [],
    onPick,
    onCook: (userId) => {
      if (picking) week.setCook(picking.date, userId);
    },
    onClear: planned
      ? () => {
          if (picking) week.clearNight(picking.date);
        }
      : undefined,
    dishes: inDraft
      ? []
      : (night?.dishes ?? []).map((d) => ({ id: d.entry.id, recipeId: d.recipe.id, title: d.recipe.title, role: d.role, time: d.time })),
    onAddDish:
      !inDraft && multiDish
        ? (recipeId) => {
            if (picking) week.addDish(picking.date, recipeId);
          }
        : undefined,
    onRemoveDish: week.removeDish,
    onDishRole: week.setDishRole,
    onStartCooking: cooking.length
      ? () => {
          // One cook per dish; the cooking heads show them all.
          for (const d of cooking) cooks.start(d.recipe.id);
          appToast.success(cooking.length > 1 ? `Cooking ${cooking.length} dishes` : `Cooking ${cooking[0].recipe.title}`);
        }
      : undefined,
  };

  return {
    week,
    today,
    weekStart,
    changeWeek,
    groceriesLinked,
    /** The draft's rows, or null while the week itself shows. */
    draft:
      draft?.map((n) => {
        const recipe = n.recipe_id ? week.recipesById.get(n.recipe_id) : undefined;
        return {
          date: n.date,
          title: recipe?.title ?? n.label ?? null,
          meta: [formatMealMinutes(recipeMinutes(recipe)), n.reason ?? week.nights.find((x) => x.date === n.date)?.hint].filter(
            (m): m is string => !!m,
          ),
        };
      }) ?? null,
    draftCount: draft?.filter((n) => n.recipe_id || n.label).length ?? 0,
    canDraft: modules.feature('meals.assistant-draft') && !draft && week.draftable.length > 0 && week.recipes.length > 0,
    drafting,
    runDraft,
    keepDraft,
    dropDraft: () => setDraft(null),
    addMissing,
    openNight: (date: string) => setPicking({ date, draft: !!draft }),
    nightSheet,
  };
}

/** The night's sheet: its search, its own-words field, and the taps on the recipe list. */
export function useMealNightSheet({ recipes, dishes = [], onPick, onOpenChange, onAddDish, onRemoveDish }: MealNightSheetProps) {
  const [query, setQuery] = useState('');
  const [other, setOther] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? recipes.filter((r) => (r.title ?? '').toLowerCase().includes(q)) : recipes;
  }, [recipes, query]);
  // The night's first dish per recipe, so each row of the book looks its dish up instead of scanning them.
  const dishByRecipe = useMemo(() => {
    const map = new Map<string, NightDish>();
    for (const dish of dishes) if (!map.has(dish.recipeId)) map.set(dish.recipeId, dish);
    return map;
  }, [dishes]);

  const pick = (p: MealPick) => {
    feel('select');
    onPick(p);
    onOpenChange(false);
    setQuery('');
    setOther('');
  };
  // Several dishes: once the night has a recipe, the list adds and removes dishes.
  const stacking = !!onAddDish && dishes.length > 0;

  return {
    query,
    setQuery,
    other,
    setOther,
    pickOther: () => {
      if (other.trim()) pick({ label: other.trim() });
    },
    shown,
    pick,
    stacking,
    dishFor: (recipeId: string) => dishByRecipe.get(recipeId),
    tapRecipe: (recipeId: string) => {
      if (!stacking) return pick({ recipeId });
      const on = dishByRecipe.get(recipeId);
      feel(on ? 'remove' : 'commit');
      if (on) onRemoveDish?.(on.id);
      else onAddDish?.(recipeId);
    },
  };
}
