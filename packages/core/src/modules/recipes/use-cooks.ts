'use client';

// Recipes v2 R2: the running cooks, shared by web and the app. Reads the
// person's cook_sessions with their recipes and steps, and gives the writes:
// start a recipe (or open the cook already running), move between steps,
// start, pause, resume, +1 min and stop a timer, and finish a cook.
//
// Gated on the `recipes.cook` module feature and on a server that has the
// table; off means the store never opens.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useAwakeInterval } from '../../hooks/use-awake-interval';
import { getStoreEnvironment, envRandomUUID } from '../../data/store-environment';
import { cookSessions$ } from '../../data/stores/cook-sessions-store';
import { recipes$ } from '../../data/stores/recipes-store';
import { localPrefKey } from '../../local-prefs';
import { useModules } from '../../modules-store';
import type { Recipe, RecipeStep } from '../../types';
import {
  addTimerMinute,
  buildCookSession,
  clampStep,
  allCookTimers,
  pauseTimer,
  resumeTimer,
  startTimer,
  stopTimer,
  cookTimers,
  timerState,
  type CookSession,
  type CookTimer,
} from './cook';
import { recipeSteps } from './steps';
import { useRows } from '../../data/use-rows';

const DEVICE_KEY = localPrefKey('cook.deviceId');
let deviceId: string | null = null;

/** This device's id, so a timer rings only where it was started. */
export function cookDeviceId(): string {
  if (deviceId) return deviceId;
  let stored: string | null = null;
  try {
    stored = getStoreEnvironment().keyValue.getItem(DEVICE_KEY);
  } catch {
    stored = null;
  }
  deviceId = stored || envRandomUUID();
  if (!stored) {
    try {
      getStoreEnvironment().keyValue.setItem(DEVICE_KEY, deviceId);
    } catch {
      // A device without storage keeps the id for this run only.
    }
  }
  return deviceId;
}

/**
 * Whether any of these cooks has a timer counting down at `now`. Paused and
 * done timers show a fixed value, so the cook clock only needs to tick while
 * this is true. Pass the clock's own `now`: a running timer flips to done on
 * the tick that passes its end, and that render stops the clock.
 */
export function cookHasRunningTimer(
  sessions: readonly Pick<CookSession, 'timers'>[] | Pick<CookSession, 'timers'> | null | undefined,
  now: number,
): boolean {
  if (!sessions) return false;
  const list = Array.isArray(sessions) ? sessions : [sessions as Pick<CookSession, 'timers'>];
  for (const session of list) {
    for (const timer of cookTimers(session)) {
      if (timerState(timer, now) === 'running') return true;
    }
  }
  return false;
}

/**
 * Now, ticking once a second while `active`. `active` may be a test of the
 * clock's own `now` (e.g. `(now) => cookHasRunningTimer(sessions, now)`), so
 * the clock stops on the tick where the last running timer ends.
 */
export function useCookClock(active: boolean | ((now: number) => boolean), options: { whileHidden?: boolean } = {}): number {
  const [now, setNow] = useState(() => Date.now());
  const on = typeof active === 'function' ? active(now) : active;
  // Before paint, so a clock that starts again (a timer resumed, the cook
  // heads back from cook mode) never shows a stale time for a frame.
  useLayoutEffect(() => {
    if (on) setNow(Date.now());
  }, [on]);
  // Holds while its page is out of sight, and reads the time once it shows again.
  // `whileHidden`: the web's tab title counts down while you use another tab.
  useAwakeInterval(() => setNow(Date.now()), 1000, on, options);
  return now;
}

export interface RunningCook {
  session: CookSession;
  recipe: Recipe;
  steps: RecipeStep[];
  /** The step the cook is on, clamped to the recipe's steps. */
  step: number;
}

export interface UseCooks {
  /** The feature is on and the server has the table. */
  enabled: boolean;
  /** Oldest first, so heads keep their order. */
  cooks: RunningCook[];
  cookForRecipe: (recipeId: string) => RunningCook | null;
  /**
   * Start cooking a recipe; returns the cook id. A recipe already running is
   * not started twice. `withTimer` also starts that step timer.
   */
  start: (recipeId: string, withTimer?: { step: number; index: number }) => string | null;
  setStep: (cookId: string, step: number) => void;
  next: (cookId: string) => void;
  back: (cookId: string) => void;
  startStepTimer: (cookId: string, step: number, index: number) => void;
  pause: (cookId: string, timerId: string) => void;
  resume: (cookId: string, timerId: string) => void;
  addMinute: (cookId: string, timerId: string) => void;
  stopTimer: (cookId: string, timerId: string) => void;
  /** Ends a cook before it is done; restore undoes it. */
  finish: (cookId: string) => void;
  /** Ends a cook whose meal is ready, and tells who listens (onCooked). */
  cooked: (cookId: string) => void;
  /** Undo a finish made in this app session. */
  restore: (cookId: string) => void;
}

const cookedListeners = new Set<(cook: RunningCook) => void>();
/** Hears of every meal that is ready, wherever its Finish button is. Returns the way to stop. */
export function onCooked(listen: (cook: RunningCook) => void): () => void {
  cookedListeners.add(listen);
  return () => void cookedListeners.delete(listen);
}

/** Cooks finished in this app session, so Undo can bring them back. */
const finished = new Map<string, CookSession>();

export function useCooks(groupId: string | null | undefined, userId: string | null | undefined): UseCooks {
  const modules = useModules();
  const enabled = modules.feature('recipes.cook') && modules.server('recipes.cook') && !!groupId;
  const store$ = cookSessions$(enabled ? groupId : undefined);
  const recs$ = recipes$(enabled ? groupId : undefined);
  useReconnectSync(store$);
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(store$, userId);

  const sessions = useRows(store$, (s) => (!userId || !s.user_id || s.user_id === userId),);
  // Through useRows: the same array until a recipe really changes, so the
  // cooks below are not rebuilt on every render (the whole-store read made a
  // new record each time).
  const recipeRows = useRows(recs$);
  const recipes = useMemo(() => {
    const out: Record<string, Recipe> = {};
    for (const r of recipeRows) out[r.id] = r as Recipe;
    return out;
  }, [recipeRows]);

  const cooks = useMemo(() => {
    const out: RunningCook[] = [];
    for (const session of sessions) {
      const recipe = recipes[session.recipe_id];
      if (!recipe || recipe.deleted) continue;
      const steps = recipeSteps(recipe);
      out.push({ session, recipe, steps, step: clampStep(session.step, steps.length) });
    }
    return out.sort((a, b) => (a.session.started_at ?? '').localeCompare(b.session.started_at ?? ''));
  }, [sessions, recipes]);

  const byId = useCallback((id: string) => cooks.find((c) => c.session.id === id) ?? null, [cooks]);

  const cookForRecipe = useCallback(
    (recipeId: string) => cooks.find((c) => c.recipe.id === recipeId) ?? null,
    [cooks],
  );

  const start = useCallback(
    (recipeId: string, withTimer?: { step: number; index: number }) => {
      if (!enabled || !groupId) return null;
      const running = cooks.find((c) => c.recipe.id === recipeId);
      const recipe = recipes[recipeId];
      const t = withTimer && recipe ? recipeSteps(recipe)[withTimer.step]?.timers[withTimer.index] : undefined;
      const timerInput = t && withTimer ? { ...withTimer, label: t.label, seconds: t.seconds } : null;
      if (running) {
        if (timerInput) {
          patchRow(running.session.id, {
            timers: startTimer(allCookTimers(running.session), timerInput, cookDeviceId(), Date.now()),
          });
        }
        return running.session.id;
      }
      const session = buildCookSession({ groupId, userId: userId ?? null, recipeId });
      if (timerInput) {
        session.step = timerInput.step;
        session.timers = startTimer([], timerInput, cookDeviceId(), Date.now());
      }
      writeRow(session);
      return session.id;
    },
    [enabled, groupId, userId, cooks, recipes, writeRow, patchRow],
  );

  const setTimers = useCallback(
    (cookId: string, fn: (timers: CookTimer[], now: number) => CookTimer[]) => {
      const cook = byId(cookId);
      if (!cook) return;
      patchRow(cookId, { timers: fn(allCookTimers(cook.session), Date.now()) });
    },
    [byId, patchRow],
  );

  const setStep = useCallback(
    (cookId: string, step: number) => {
      const cook = byId(cookId);
      if (!cook) return;
      const next = clampStep(step, cook.steps.length);
      if (next !== cook.session.step) patchRow(cookId, { step: next });
    },
    [byId, patchRow],
  );

  const finish = (cookId: string) => {
    const cook = byId(cookId);
    if (cook) finished.set(cookId, cook.session);
    softDeleteRow(cookId);
  };

  return {
    enabled,
    cooks,
    cookForRecipe,
    start,
    setStep,
    next: (cookId) => {
      const cook = byId(cookId);
      if (cook) setStep(cookId, cook.step + 1);
    },
    back: (cookId) => {
      const cook = byId(cookId);
      if (cook) setStep(cookId, cook.step - 1);
    },
    startStepTimer: (cookId, step, index) => {
      const cook = byId(cookId);
      const t = cook?.steps[step]?.timers[index];
      if (!t) return;
      setTimers(cookId, (timers, now) =>
        startTimer(timers, { step, index, label: t.label, seconds: t.seconds }, cookDeviceId(), now),
      );
    },
    pause: (cookId, timerId) => setTimers(cookId, (timers, now) => pauseTimer(timers, timerId, now)),
    resume: (cookId, timerId) => setTimers(cookId, (timers, now) => resumeTimer(timers, timerId, cookDeviceId(), now)),
    addMinute: (cookId, timerId) =>
      setTimers(cookId, (timers, now) => addTimerMinute(timers, timerId, cookDeviceId(), now)),
    stopTimer: (cookId, timerId) => setTimers(cookId, (timers) => stopTimer(timers, timerId)),
    finish,
    cooked: (cookId) => {
      const cook = byId(cookId);
      finish(cookId);
      if (cook) cookedListeners.forEach((listen) => listen(cook));
    },
    // The finished row may already have left the store (a synced delete
    // drops it), so Undo starts the same cook again as a new row.
    restore: (cookId) => {
      const old = finished.get(cookId);
      if (!old || !groupId) return;
      finished.delete(cookId);
      writeRow({
        ...buildCookSession({ groupId, userId: userId ?? null, recipeId: old.recipe_id }),
        step: old.step,
        timers: allCookTimers(old),
        started_at: old.started_at,
      });
    },
  };
}

/**
 * Cook mode's own cook: opening the page starts the recipe, or picks up the
 * one already running. Once a cook was seen the page never starts another, so
 * Finish and Stop end it for good. `ready`: the recipe is there to cook.
 */
export function useOpenCook(cooks: UseCooks, recipeId: string, ready: boolean): RunningCook | null {
  const cook = cooks.cookForRecipe(recipeId);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (opened.current === recipeId || !cooks.enabled || !ready) return;
    opened.current = recipeId;
    if (!cook) cooks.start(recipeId);
  }, [cooks, cook, recipeId, ready]);
  return cook;
}
