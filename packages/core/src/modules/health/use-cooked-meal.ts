'use client';

// "Finished cooking" on the phone: a meal that is ready can go into the phone's
// health store as one serving, with the recipe's own numbers. It stays there
// and never goes to the account. Asked after each meal; a no is kept, and
// Settings > Health turns it on again. Not asked for a recipe with no kcal.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { appToast } from '../../app-toast';
import { errorText } from '../../error-text';
import { feel } from '../../feel';
import { formatNumber } from '../../locale';
import { onLocalPrefsPersonChange, readLocalPref, writeLocalPref } from '../../local-prefs';
import { cleanNutrition } from '../recipes/nutrition';
import { onCooked } from '../recipes/use-cooks';
import type { PhoneHealth, PhoneMeal } from './phone-health';

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
onLocalPrefsPersonChange(tell);
const read = () => readLocalPref('health.meals');

/** null: never answered. */
export const keepMealsChoice = (on: boolean) => {
  writeLocalPref('health.meals', on ? 'on' : 'off');
  tell();
};
export const useMealsChoice = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    read,
    () => null,
  );

interface Ready extends Omit<PhoneMeal, 'at'> {
  line: string;
}

/** Mounted once in the phone app. `phone` is null where there is no health store; `on`: Recipes and Health's Activity are on. */
export function useCookedMeal(phone: PhoneHealth | null, on: boolean) {
  const [meal, setMeal] = useState<Ready | null>(null);
  const [open, setOpen] = useState(false);
  const [add, setAdd] = useState(true);
  const sending = useRef(false);

  useEffect(() => {
    if (!phone || !on) return;
    return onCooked(({ session, recipe }) => {
      const n = cleanNutrition(recipe.nutrition);
      if (!n?.kcal || read() === 'off') return;
      const { kcal, protein_g, carbs_g, fat_g } = n;
      phone
        .status()
        .then((status) => {
          if (status !== 'ready') return;
          setMeal({ id: session.id, name: recipe.title, kcal, protein_g, carbs_g, fat_g, line: `${recipe.title}, ${n.from === 'estimate' ? 'about ' : ''}${formatNumber(kcal)} kcal` });
          setAdd(true);
          setOpen(true);
        })
        .catch(() => {} /* the meal is cooked either way */);
    });
  }, [phone, on]);

  const done = async () => {
    if (!phone || !meal || sending.current) return;
    setOpen(false);
    if (!add) return keepMealsChoice(false);
    sending.current = true;
    try {
      const { line: _line, ...serving } = meal;
      const may = await phone.askMeals();
      // A no in the phone's own question is a no here too. Settings > Health turns it on again.
      keepMealsChoice(may);
      if (!may) return void appToast.error(`${phone.name} does not let Rooftap add meals.`);
      await phone.addMeal({ ...serving, at: new Date() });
      feel('commit');
      appToast.success(`Added to ${phone.name}`);
    } catch (err) {
      appToast.error(errorText(err, `Could not add it to ${phone.name}.`));
    } finally {
      sending.current = false;
    }
  };

  return {
    open: open && on,
    title: 'Finished cooking',
    line: meal?.line ?? '',
    label: `Add my serving to ${phone?.name ?? 'your phone'}`,
    add,
    setAdd,
    done: () => void done(),
    close: () => setOpen(false),
  };
}
