'use client';

// Settings > Groceries on both apps: the order aisles take on the list, each
// aisle's default unit, and what the X on a running-low suggestion does. All
// three live in user_settings, so they follow the person to every device.

import { useEffect, useRef, useState } from 'react';
import { keptRead } from '../../data/kept-reads';
import { getStoreEnvironment } from '../../data/store-environment';
import { removeLocalPref, writeLocalPref } from '../../local-prefs';
import type { GroceryCustomAisle, UserSettings } from '../../types';
import { useSaveSettings } from '../../use-user-setting';
import { fetchCustomAisles } from './custom-aisles';
import { AISLE_ORDER } from './groceries';
import { groceryDismissSettingValue, resolveGroceryDismissAction, type GroceryDismissSetting } from './grocery-dismiss';

const BUILT_IN = AISLE_ORDER as readonly string[];

/** The web Groceries page starts from this device's copy of the order, so it follows what the server holds. */
function keepOrderHere(order: string[] | null | undefined) {
  try {
    if (order?.length) writeLocalPref('groceries.aisleOrder', JSON.stringify(order));
    else removeLocalPref('groceries.aisleOrder');
  } catch {
    // Storage blocked: the stored setting still applies.
  }
}

/** `base` with every known aisle once: those it names in its order, then the rest. */
export function mergedAisleOrder(base: readonly string[], known: readonly string[]): string[] {
  return [...base.filter((a) => known.includes(a)), ...known.filter((a) => !base.includes(a))];
}

export function useGroceriesSettings(userSettings: UserSettings | null, groupId: string | null | undefined) {
  const [customAisles, setCustomAisles] = useState<GroceryCustomAisle[]>([]);
  const [order, setOrder] = useState<string[]>([...BUILT_IN]);
  const [units, setUnits] = useState<Record<string, string>>({});
  const [resetting, setResetting] = useState(false);
  const orderRead = useRef(false);
  const unitsRead = useRef(false);
  const { save, failed } = useSaveSettings();

  useEffect(() => {
    if (!groupId) return;
    void keptRead(`aisles:${groupId}`, () => fetchCustomAisles(getStoreEnvironment().supabase, groupId)).then(setCustomAisles, () => {
      // Offline and never read here: the built-in aisles still show.
    });
  }, [groupId]);

  // A save that failed: both are filled in again from the stored settings.
  useEffect(() => {
    if (!failed) return;
    orderRead.current = false;
    unitsRead.current = false;
  }, [failed]);

  // The saved units, once.
  useEffect(() => {
    if (unitsRead.current || !userSettings) return;
    unitsRead.current = true;
    setUnits(userSettings.grocery_aisle_units ?? {});
  }, [userSettings, failed]);

  // The saved order once, then this panel's own; aisles that load late join at the end.
  useEffect(() => {
    const known = [...BUILT_IN, ...customAisles.map((a) => a.name)];
    setOrder((prev) => {
      let base: readonly string[] = prev;
      if (!orderRead.current) {
        const stored = userSettings?.grocery_aisle_order;
        base = Array.isArray(stored) && stored.length ? stored : BUILT_IN;
        if (userSettings) orderRead.current = true;
      }
      const merged = mergedAisleOrder(base, known);
      return merged.length === prev.length && merged.every((a, i) => a === prev[i]) ? prev : merged;
    });
  }, [userSettings, customAisles, failed]);

  const saveOrder = async (next: string[] | null) => {
    keepOrderHere(next);
    if (!(await save({ grocery_aisle_order: next }))) keepOrderHere(userSettings?.grocery_aisle_order);
  };

  const reorder = (next: string[]) => {
    setOrder(next);
    void saveOrder(next);
  };

  return {
    customAisles,
    order,
    reorder,
    /** Moves one aisle a step up (-1) or down (1). */
    move: (aisle: string, step: -1 | 1) => {
      const at = order.indexOf(aisle);
      const to = at + step;
      if (at === -1 || to < 0 || to >= order.length) return;
      const next = [...order];
      [next[at], next[to]] = [next[to], next[at]];
      reorder(next);
    },
    isCustomOrder: Array.isArray(userSettings?.grocery_aisle_order) && userSettings.grocery_aisle_order.length > 0,
    resetting,
    resetOrder: async () => {
      setResetting(true);
      orderRead.current = true; // the cleared column must not bring an older order back
      setOrder([...BUILT_IN, ...customAisles.map((a) => a.name)]);
      await saveOrder(null);
      setResetting(false);
    },
    units,
    setUnit: (aisle: string, value: string) => {
      const next = { ...units };
      if (value.trim()) next[aisle] = value.trim();
      else delete next[aisle];
      setUnits(next);
      // Once typing settles, not on every letter.
      void save({ grocery_aisle_units: next }, 600);
    },
    dismiss: (resolveGroceryDismissAction(userSettings?.grocery_suggest_dismiss) ?? 'ask') as GroceryDismissSetting,
    changeDismiss: (setting: GroceryDismissSetting) =>
      void save({ grocery_suggest_dismiss: groceryDismissSettingValue(setting) }),
  };
}
